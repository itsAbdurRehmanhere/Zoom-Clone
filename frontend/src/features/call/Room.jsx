import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import PeerManager from "../../lib/PeerManager";
import Signaling from "../../lib/signaling";
import useLocalMedia, { describeMediaError } from "../../lib/useLocalMedia";
import { fetchRoom } from "../rooms/roomsSlice";
import {
  addPeer,
  removePeer,
  resetParticipants,
  setPeers,
  setSelf,
  updatePeer,
} from "./participantsSlice";
import VideoGrid from "./VideoGrid";
import Controls from "./Controls";
import { toggleCam, toggleMic } from "./callSettingsSlice";
import ChatPanel from "./ChatPanel";
import { addMessages, clearChat, setMessages, toggleChat } from "./chatSlice";
import getGuestId from "../../lib/guest";
import HostPanel from "./HostPanel";
import useIsMobile from "../../lib/useIsMobile";
import useCountdown from "../../lib/useCountdown";

const CLOSE_MESSAGES = {
  4401: "Your session expired. Please log in again.",
  4403: "This meeting is full.",
  4404: "Meeting not found.",
  4405: "You were removed from this meeting by the host.",
  4406: "This meeting is locked by the host.",
  4407: "The host declined your request to join.",
  4409: "This meeting has not started yet. Please try again at the scheduled time.",
};

// these mean "don't retry": the server said no on purpose
const FATAL_CODES = new Set([4400, 4401, 4403, 4404, 4405, 4406, 4407, 4409]);
// waits between attempts: about 75 seconds in total, enough for a Render cold start
const RETRY_DELAYS = [1000, 2000, 4000, 8000, 15000, 15000, 15000, 15000];

function formatTime(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function Room() {
  const { code } = useParams();
  const displayName = useSelector((state) => state.callSettings.displayName);

  // refreshed the page or came from a link: go through the lobby first
  if (!displayName) return <Navigate to={`/room/${code}/lobby`} replace />;
  return <CallScreen code={code} />;
}

function CallScreen({ code }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const token = useSelector((state) => state.auth.token);
  const room = useSelector((state) => state.rooms.current);
  const settings = useSelector((state) => state.callSettings);
  const participants = useSelector((state) => state.participants.byId);
  const chatOpen = useSelector((state) => state.chat.open);
  const unread = useSelector((state) => state.chat.unread);

  const sendChat = (text, isPrivate) =>
    signalingRef.current?.send({ type: "chat", text, private: isPrivate });
  const [isHost, setIsHost] = useState(false);
  const [myKey, setMyKey] = useState(null);
  const [roomSettings, setRoomSettings] = useState(null);
  const [hostOpen, setHostOpen] = useState(false);

  const [remoteStreams, setRemoteStreams] = useState({});
  const [connectionError, setConnectionError] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const sharing = screenStream !== null;

  const [waiting, setWaiting] = useState(false);
  const [waitingList, setWaitingList] = useState([]);
  const [facing, setFacing] = useState("user");

  const [timing, setTiming] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);
  const secondsLeft = useCountdown(timing?.endsAt, timing?.offset ?? 0);
  const endedPath = `/room/${code}/ended`;

  const signalingRef = useRef(null);
  const managerRef = useRef(null);
  const screenRef = useRef(null);
  const stateRef = useRef({ micOn: settings.micOn, camOn: settings.camOn });

  const {
    stream,
    error: mediaError,
    devices,
  } = useLocalMedia({
    audioDeviceId: settings.audioDeviceId,
    videoDeviceId: settings.videoDeviceId,
  });
  const isMobile = useIsMobile();
  const canFlip = isMobile && devices.videoInputs.length > 1;

  const sendState = useCallback(() => {
    signalingRef.current?.send({ type: "state", ...stateRef.current });
  }, []);

  useEffect(() => {
    dispatch(fetchRoom(code));
  }, [code, dispatch]);

  // apply mic/camera on/off to the real tracks
  useEffect(() => {
    stream?.getAudioTracks().forEach((t) => (t.enabled = settings.micOn));
    stream?.getVideoTracks().forEach((t) => (t.enabled = settings.camOn));
  }, [stream, settings.micOn, settings.camOn]);

  // tell everyone else whenever it changes
  useEffect(() => {
    stateRef.current = {
      micOn: settings.micOn,
      camOn: settings.camOn || sharing,
    };
    sendState();
  }, [settings.micOn, settings.camOn, sharing, sendState]);

  const stopSharing = useCallback(() => {
    screenRef.current?.getTracks().forEach((t) => t.stop());
    screenRef.current = null;
    setScreenStream(null);
    managerRef.current?.setVideoTrack(null);
  }, []);

  const startSharing = async () => {
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      const track = screen.getVideoTracks()[0];
      track.onended = stopSharing; // the browser's own "Stop sharing" bar
      screenRef.current = screen;
      setScreenStream(screen);
      await managerRef.current?.setVideoTrack(track);
    } catch (err) {
      if (err.name !== "NotAllowedError") console.error(err); // picker cancelled
    }
  };

  const toggleShare = () =>
    screenRef.current ? stopSharing() : startSharing();
  const micAllowed = isHost || (roomSettings?.audience_mic ?? true);
  const camAllowed = isHost || (roomSettings?.audience_cam ?? true);
  const chatAllowed = isHost || (roomSettings?.chat_enabled ?? true);

  // when the host turns mic/camera off for the audience, switch ours off too
  useEffect(() => {
    if (!micAllowed && settings.micOn) dispatch(toggleMic());
  }, [micAllowed, settings.micOn, dispatch]);

  useEffect(() => {
    if (!camAllowed && settings.camOn) dispatch(toggleCam());
  }, [camAllowed, settings.camOn, dispatch]);

  useEffect(() => {
    if (!camAllowed && screenRef.current) stopSharing();
  }, [camAllowed, stopSharing]);

  const updateRoom = (changes) =>
    signalingRef.current?.send({
      type: "host",
      action: "settings",
      ...changes,
    });
  const kickPeer = (peerId) =>
    signalingRef.current?.send({
      type: "host",
      action: "kick",
      peer_id: peerId,
    });
  const admitPeer = (peerId) =>
    signalingRef.current?.send({
      type: "host",
      action: "admit",
      peer_id: peerId,
    });
  const denyPeer = (peerId) =>
    signalingRef.current?.send({
      type: "host",
      action: "deny",
      peer_id: peerId,
    });

  const openCamera = (mode) =>
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { exact: mode } } })
      .then((s) => s.getVideoTracks()[0]);

  const flipCamera = async () => {
    if (!stream) return;
    const next = facing === "user" ? "environment" : "user";
    const old = stream.getVideoTracks()[0];
    old?.stop(); // many phones can't open two cameras at once
    let track;
    try {
      track = await openCamera(next);
      setFacing(next);
    } catch {
      try {
        track = await openCamera(facing); // switching failed: bring the old one back
      } catch {
        return;
      }
    }
    track.enabled = settings.camOn;
    if (old) stream.removeTrack(old);
    stream.addTrack(track);
    await managerRef.current?.replaceCameraTrack(track);
  };

  // only one side panel open at a time
  const handleToggleChat = () => {
    if (!chatOpen) setHostOpen(false);
    dispatch(toggleChat());
  };
  const handleToggleHost = () => {
    if (!hostOpen && chatOpen) dispatch(toggleChat());
    setHostOpen((o) => !o);
  };

  // stop sharing if the user leaves the page
  useEffect(() => stopSharing, [stopSharing]);

  // useEffect(() => {
  //   if (!stream && !mediaError) return;

  //   let cancelled = false;
  //   const signaling = new Signaling(code);
  //   const manager = new PeerManager({
  //     signaling,
  //     localStream: stream,
  //     onRemoteStream: (peerId, remote) =>
  //       setRemoteStreams((prev) => ({ ...prev, [peerId]: remote })),
  //     onConnectionState: (peerId, state) =>
  //       dispatch(updatePeer({ peer_id: peerId, connectionState: state })),
  //   });
  //   signalingRef.current = signaling;
  //   managerRef.current = manager;

  //   signaling
  //     .on("peer_joined", ({ peer }) => {
  //       dispatch(addPeer(peer));
  //       sendState(); // so the newcomer learns our mic/camera state
  //     })
  //     .on("offer", (msg) => manager.handleOffer(msg))
  //     .on("answer", (msg) => manager.handleAnswer(msg))
  //     .on("ice", (msg) => manager.addIce(msg.from, msg.candidate))
  //     .on("peer_state", (msg) =>
  //       dispatch(
  //         updatePeer({
  //           peer_id: msg.peer_id,
  //           micOn: msg.micOn,
  //           camOn: msg.camOn,
  //         }),
  //       ),
  //     )
  //     .on("peer_left", ({ peer_id }) => {
  //       manager.removePeer(peer_id);
  //       dispatch(removePeer(peer_id));
  //       setRemoteStreams((prev) => {
  //         const next = { ...prev };
  //         delete next[peer_id];
  //         return next;
  //       });
  //     })
  //     .on("close", (e) => {
  //       if (e.code === 4410) navigate(endedPath, { replace: true });
  //       else setConnectionError(CLOSE_MESSAGES[e.code] || "Connection lost.");
  //     })
  //     .on("meeting_ended", () => navigate(endedPath, { replace: true }))
  //     .on("chat", (msg) => dispatch(addMessages(msg)))
  //     .on("room_settings", (m) => setRoomSettings(m.settings))
  //     .on("waiting", () => setWaiting(true))
  //     .on("waiting_list", (m) => setWaitingList(m.waiting ?? []));

  //   signaling
  //     .connect({ token, name: settings.displayName, guestId: getGuestId() })
  //     .then(async (joined) => {
  //       if (cancelled) return;
  //       setWaiting(false);
  //       if (joined.ends_at) {
  //         setTiming({
  //           endsAt: Date.parse(joined.ends_at),
  //           offset: Date.parse(joined.server_now) - Date.now(),
  //         });
  //       }
  //       if (joined.ice_servers) manager.iceServers = joined.ice_servers;
  //       setIsHost(joined.you?.is_host ?? false);
  //       setMyKey(joined.you?.key ?? null);
  //       setRoomSettings(joined.settings ?? null);
  //       dispatch(setSelf(joined.peer_id));
  //       dispatch(setPeers(joined.peers));
  //       dispatch(setMessages(joined.messages ?? []));
  //       sendState();
  //       for (const p of joined.peers) await manager.callPeer(p.peer_id);
  //     })
  //     .catch((e) => {
  //       if (cancelled) return;
  //       if (e?.code === 4410) navigate(endedPath, { replace: true });
  //       else setConnectionError(CLOSE_MESSAGES[e?.code] || "Could not connect.");
  //     });

  //   return () => {
  //     cancelled = true;
  //     signalingRef.current = null;
  //     managerRef.current = null;
  //     signaling.close();
  //     manager.closeAll();
  //     dispatch(resetParticipants());
  //     dispatch(clearChat());
  //     setRemoteStreams({});
  //   };
  // }, [
  //   stream,
  //   mediaError,
  //   code,
  //   token,
  //   settings.displayName,
  //   dispatch,
  //   sendState,
  // ]);

    useEffect(() => {
    if (!stream && !mediaError) return;

    let cancelled = false;
    let retryTimer = null;
    let attempt = 0;

    const fail = (message) => {
      setReconnecting(false);
      setConnectionError(message);
    };

    const scheduleRetry = () => {
      if (cancelled) return;
      if (attempt >= RETRY_DELAYS.length) {
        fail("Connection lost. Please rejoin the meeting.");
        return;
      }
      setReconnecting(true);
      retryTimer = setTimeout(join, RETRY_DELAYS[attempt++]);
    };

    function join() {
      if (cancelled) return;

      const signaling = new Signaling(code);
      const manager = new PeerManager({
        signaling,
        localStream: stream,
        onRemoteStream: (peerId, remote) =>
          setRemoteStreams((prev) => ({ ...prev, [peerId]: remote })),
        onConnectionState: (peerId, state) =>
          dispatch(updatePeer({ peer_id: peerId, connectionState: state })),
      });
      signalingRef.current = signaling;
      managerRef.current = manager;

      signaling
        .on("peer_joined", ({ peer }) => {
          dispatch(addPeer(peer));
          sendState(); // so the newcomer learns our mic/camera state
        })
        .on("offer", (msg) => manager.handleOffer(msg))
        .on("answer", (msg) => manager.handleAnswer(msg))
        .on("ice", (msg) => manager.addIce(msg.from, msg.candidate))
        .on("peer_state", (msg) =>
          dispatch(
            updatePeer({
              peer_id: msg.peer_id,
              micOn: msg.micOn,
              camOn: msg.camOn,
            }),
          ),
        )
        .on("peer_left", ({ peer_id }) => {
          manager.removePeer(peer_id);
          dispatch(removePeer(peer_id));
          setRemoteStreams((prev) => {
            const next = { ...prev };
            delete next[peer_id];
            return next;
          });
        })
        .on("close", (e) => {
          if (cancelled || signalingRef.current !== signaling) return; // old socket
          if (e.code === 4410) {
            navigate(endedPath, { replace: true });
            return;
          }
          if (FATAL_CODES.has(e.code)) {
            fail(CLOSE_MESSAGES[e.code] || "Connection lost.");
            return;
          }
          // network drop or server restart: throw away the peer connections and rejoin
          manager.closeAll();
          dispatch(resetParticipants());
          setRemoteStreams({});
          scheduleRetry();
        })
        .on("meeting_ended", () => navigate(endedPath, { replace: true }))
        .on("chat", (msg) => dispatch(addMessages(msg)))
        .on("room_settings", (m) => setRoomSettings(m.settings))
        .on("waiting", () => setWaiting(true))
        .on("waiting_list", (m) => setWaitingList(m.waiting ?? []));

      signaling
        .connect({ token, name: settings.displayName, guestId: getGuestId() })
        .then(async (joined) => {
          if (cancelled || signalingRef.current !== signaling) return;
          attempt = 0;
          setReconnecting(false);
          setWaiting(false);
          if (joined.ends_at) {
            setTiming({
              endsAt: Date.parse(joined.ends_at),
              offset: Date.parse(joined.server_now) - Date.now(),
            });
          }
          if (joined.ice_servers) manager.iceServers = joined.ice_servers;
          setIsHost(joined.you?.is_host ?? false);
          setMyKey(joined.you?.key ?? null);
          setRoomSettings(joined.settings ?? null);
          dispatch(setSelf(joined.peer_id));
          dispatch(setPeers(joined.peers));
          dispatch(setMessages(joined.messages ?? []));
          sendState();
          for (const p of joined.peers) await manager.callPeer(p.peer_id);
        })
        .catch(() => {}); // failures are handled by the "close" handler above
    }

    join();

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      const signaling = signalingRef.current;
      const manager = managerRef.current;
      signalingRef.current = null;
      managerRef.current = null;
      signaling?.close();
      manager?.closeAll();
      dispatch(resetParticipants());
      dispatch(clearChat());
      setRemoteStreams({});
    };
  }, [
    stream,
    mediaError,
    code,
    token,
    settings.displayName,
    dispatch,
    sendState,
  ]);
  const copyLink = () =>
    navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);

  if (connectionError) {
    return (
      <div className="p-6 text-white">
        <p>{connectionError}</p>
        <Link to="/" className="text-blue-400">
          Back to dashboard
        </Link>
      </div>
    );
  }

  if (waiting) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-slate-900 p-6 text-center text-white">
        <p className="text-lg font-medium">
          Waiting for the host to let you in…
        </p>
        <p className="text-sm text-slate-400">{room?.title}</p>
        <button
          onClick={() => navigate("/")}
          className="rounded bg-slate-700 px-4 py-2 text-sm"
        >
          Leave
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-slate-900 text-white">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-700 px-4 py-2 sm:py-3">
        <div className="min-w-0">
          <h1 className="truncate font-medium">{room?.title}</h1>
          <p className="text-xs text-slate-400">{code}</p>
        </div>
        {secondsLeft !== null && (
          <span
            title="Time left in this meeting"
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium tabular-nums ${
              secondsLeft <= 300 ? "bg-red-600" : "bg-slate-700"
            }`}
          >
            {formatTime(secondsLeft)} left
          </span>
        )}
      </header>

      {isHost && waitingList.length > 0 && !hostOpen && (
        <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-900 px-4 py-2 text-sm">
          <span className="min-w-0 truncate">
            {waitingList[0].name}
            {waitingList.length > 1 &&
              ` and ${waitingList.length - 1} more`}{" "}
            want to join
          </span>
          <div className="flex shrink-0 gap-2">
            <button
              onClick={() => admitPeer(waitingList[0].peer_id)}
              className="rounded bg-green-600 px-3 py-1"
            >
              Admit
            </button>
            <button
              onClick={() => setHostOpen(true)}
              className="rounded bg-slate-700 px-3 py-1"
            >
              Review
            </button>
          </div>
        </div>
      )}

      {mediaError && (
        <p className="bg-yellow-900 px-4 py-2 text-sm">
          {describeMediaError(mediaError)} You joined without camera or mic.
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        <VideoGrid
          localStream={sharing ? screenStream : stream}
          localName={settings.displayName}
          localMirrored={!sharing}
          camOn={settings.camOn || sharing}
          micOn={settings.micOn}
          remoteStreams={remoteStreams}
          participants={participants}
        />
        {chatOpen && (
          <ChatPanel
            onSend={sendChat}
            onClose={() => dispatch(toggleChat())}
            isHost={isHost}
            myKey={myKey}
            chatBlocked={!chatAllowed}
          />
        )}
        {isHost && hostOpen && (
          <HostPanel
            settings={roomSettings}
            participants={participants}
            waiting={waitingList}
            onAdmit={admitPeer}
            onDeny={denyPeer}
            onChange={updateRoom}
            onKick={kickPeer}
            onClose={() => setHostOpen(false)}
          />
        )}
      </div>

      <Controls
        micOn={settings.micOn}
        camOn={settings.camOn}
        sharing={sharing}
        hasMedia={!!stream}
        micBlocked={!micAllowed}
        camBlocked={!camAllowed}
        isHost={isHost}
        hostOpen={hostOpen}
        onToggleMic={() => dispatch(toggleMic())}
        onToggleCam={() => dispatch(toggleCam())}
        onToggleShare={toggleShare}
        onCopyLink={copyLink}
        onLeave={() => navigate("/")}
        chatOpen={chatOpen}
        unread={unread}
        onToggleChat={handleToggleChat}
        onToggleHost={handleToggleHost}
      />
    </div>
  );
}

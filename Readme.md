# Zoom Clone

A Zoom-style video meeting app built from scratch: real-time WebRTC calls, a FastAPI signaling server, guest access with host controls, a waiting room, scheduled 1-hour meetings, and in-meeting chat with private-to-host messages.

**Live demo:** https://zoom-clone-orcin-two.vercel.app
(Hosted on free tiers. The first request after a long idle period can take up to a minute while the backend wakes up.)

<!-- Add a demo GIF here: -->
<!-- ![Demo](docs/demo.gif) -->

## Features

**Meetings**
- Sign up or log in to create a meeting. Anyone with the link or code can join as a guest, with no account needed.
- Instant or scheduled meetings. Before the scheduled time only the host can enter.
- Every meeting lasts up to 1 hour, with a live countdown. When time is up everyone is moved to a "This meeting has ended" page, and the link cannot be reopened.
- Dashboard with your meetings (open, scheduled, ended).

**Host controls**
- **Waiting room:** lock the meeting and admit or deny each person who asks to join. Unlocking admits everyone waiting.
- Remove (kick) a participant.
- Turn chat on or off, and allow or block the audience's microphone, camera and screen sharing.

**In the call**
- Multi-party WebRTC video grid that adapts to the screen.
- Mute, camera on/off, screen sharing, copy invite link, leave.
- Active speaker ring, detected with the Web Audio API.
- **Mobile:** responsive layout, full-screen chat and host panels, and a front/back camera flip.
- **Chat:** messages go to everyone, or privately to the host only. Privacy is enforced on the server, including chat history. Every meeting starts with an empty chat.
- **Auto-reconnect:** if the connection drops or the server restarts, the client rejoins automatically and rebuilds the peer connections.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React, Vite, JavaScript, React Router, Redux Toolkit, Tailwind CSS v4 |
| Backend | FastAPI, SQLAlchemy, PostgreSQL, PyJWT, pwdlib (argon2), httpx |
| Real time | WebRTC (peer-to-peer media), WebSocket signaling, STUN and TURN |
| Hosting | Vercel (frontend), Render (backend), Neon (Postgres), Metered Open Relay (TURN) |

## How it works

Video and audio never pass through the server. The server only helps browsers find each other.

```mermaid
sequenceDiagram
    participant A as Browser A (already in room)
    participant S as FastAPI signaling (WebSocket)
    participant B as Browser B (joins)

    B->>S: join { token?, name, guest_id }
    S-->>B: joined (peers, settings, ICE servers, end time)
    S-->>A: peer_joined
    B->>S: offer (to A)
    S->>A: offer (relayed)
    A->>S: answer
    S->>B: answer (relayed)
    A-->>B: ICE candidates (via signaling)
    A<<->>B: Direct audio/video (WebRTC)
```

- **Signaling:** a WebSocket at `/ws/room/{code}`. The first message must be `join`, so credentials never appear in a URL. The server relays `offer`, `answer` and `ice`, and broadcasts participant state, chat and host actions.
- **Identity:** a valid token means a logged-in user. No token means a guest, identified by a random id kept in the browser. The server stores only a hash of it. The host is decided on the server (account id equals the room's host id), never by the client.
- **Mesh topology:** every participant holds one `RTCPeerConnection` per other participant. The newcomer sends the offers, which avoids both sides offering at once (glare).
- **ICE handling:** candidates that arrive before the remote description is set are queued and flushed afterwards. TURN credentials come from the backend and are sent in the `joined` message, so only people who actually enter a room receive them.
- **Meeting clock:** the start time is stored once in the database when the first person is admitted. The deadline is start + 60 minutes, so it survives everyone leaving or the server restarting. A server timer ends the meeting, and clients show a countdown based on the server's clock.
- **Reconnect:** the client sends a heartbeat every 15 seconds and treats silence as a dropped connection. On any non-fatal drop it closes its peer connections and rejoins with backoff, for about 75 seconds in total.
- **Screen sharing and camera flip:** use `replaceTrack` on existing connections, so no renegotiation is needed.
- **State kept out of Redux:** `MediaStream` and `RTCPeerConnection` objects are not serializable, so they live in refs and a `PeerManager` class. Redux holds auth, rooms, call settings, participants and chat.

### Close codes used by the signaling socket

| Code | Meaning |
|---|---|
| 4400 | Bad join message |
| 4401 | Invalid or expired token |
| 4403 | Room full (or waiting room full) |
| 4404 | Meeting not found |
| 4405 | Removed by the host |
| 4407 | Host declined the join request |
| 4408 | Join timeout |
| 4409 | Meeting has not started yet (scheduled) |
| 4410 | Meeting has ended |

## Design decisions

- **Mesh instead of an SFU.** A mesh needs no media server, which keeps the project free to host and easy to follow. The cost is that upload bandwidth grows with each participant, so it is practical for about 4 to 6 people (the server caps a room at 6). Larger meetings would need an SFU such as LiveKit or mediasoup.
- **Server-enforced rules where possible.** The waiting room, kicking, the chat on/off switch and the meeting clock are all enforced on the server. The server also clamps the mic and camera state it relays to other participants.
- **Server-side chat privacy.** The "private to host" flag is stored with the message. Delivery goes only to the sender and the host, and history queries apply the same rule.
- **First-message authentication.** Browsers cannot set headers on a WebSocket, and putting a token in the URL leaks it into logs.
- **Short-lived DB sessions in the WebSocket handler.** Sync SQLAlchemy calls run through `asyncio.to_thread`, and sessions are opened per operation, so a long call never holds a connection.

## Project structure

```
.
├── frontend/
│   └── src/
│       ├── app/            # Redux store
│       ├── lib/            # api client, signaling, PeerManager, media and countdown hooks
│       └── features/
│           ├── auth/       # login, signup, auth slice
│           ├── rooms/      # dashboard, rooms slice
│           └── call/       # lobby, room, video grid, controls, chat, host panel, ended page
└── Backend/
    └── app/
        ├── main.py         # app, CORS, /health, router registration
        ├── config.py       # settings from environment
        ├── database.py     # engine and session
        ├── models.py       # User, Room, Message
        ├── schemas.py
        ├── security.py     # password hashing, JWT
        ├── deps.py         # auth dependencies
        ├── meeting.py      # meeting duration and "ended" rules
        ├── ws_manager.py   # in-memory room state
        └── routers/
            ├── auth.py
            ├── room.py
            ├── ice.py      # TURN/STUN credentials
            └── signaling.py
```

## Running locally

### Prerequisites

- Node.js 18+
- Python 3.10+
- A PostgreSQL database (a free [Neon](https://neon.tech) database works well, or a local Postgres)

### Backend

```bash
cd Backend
python -m venv venv
# Windows: venv\Scripts\activate    macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
```

Create `Backend/.env`:

```env
DATABASE_URL=postgresql+psycopg2://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require
SECRET_KEY=replace-with-a-long-random-string
FRONTEND_ORIGIN=http://localhost:5173
# Optional: free TURN relay (https://www.metered.ca/tools/openrelay/)
METERED_DOMAIN=
METERED_TURN_API_KEY=
```

Drop `?sslmode=require` for a local Postgres, and URL-encode special characters in the password (`@` becomes `%40`). Tables are created on startup. Then run:

```bash
uvicorn app.main:app --reload
```

The API runs at http://localhost:8000, with a health check at `/health`. Without the Metered variables the app falls back to a public STUN server only.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The app runs at http://localhost:5173. To use a different backend, set `VITE_BASE_URL` (defaults to `http://localhost:8000`). The WebSocket URL is derived from it.

To test a call locally, open the app in two browser windows. A private window works as a guest. Camera and microphone access needs HTTPS or `localhost`, so testing on a phone means using the deployed site.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | Backend | PostgreSQL connection string (`postgresql+psycopg2://...`) |
| `SECRET_KEY` | Backend | Signs JWTs |
| `FRONTEND_ORIGIN` | Backend | Allowed CORS origin. Must match the frontend URL exactly |
| `METERED_DOMAIN` | Backend | Metered account domain for TURN credentials (optional) |
| `METERED_TURN_API_KEY` | Backend | Metered API key for TURN credentials (optional) |
| `VITE_BASE_URL` | Frontend | Backend base URL |

## Deployment

| Piece | Service | Notes |
|---|---|---|
| Frontend | Vercel | Root directory `frontend`. `vercel.json` rewrites all paths to `/` for client-side routing |
| Backend | Render (free web service) | Build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Database | Neon (free Postgres) | The engine uses `pool_pre_ping=True` because the database suspends when idle |
| Keep-alive | UptimeRobot (free) | Pings `/health` every 5 minutes so the backend does not sleep |

## Known limitations

- **Free-tier hosting.** If the backend restarts, in-memory room state is lost and clients reconnect automatically. People waiting in the waiting room go back to waiting, and the kicked list resets.
- **Single process.** Room state lives in memory, so the backend runs as one process. Scaling to several workers would need a shared layer such as Redis pub/sub.
- **Mic and camera limits are enforced in the UI.** In a peer-to-peer call the server cannot stop someone's browser from sending audio or video, so "audience mic/camera off" relies on the app's own client. The server does clamp the state it relays to others. An SFU would enforce this properly.
- **A kicked guest can return** by clearing browser storage, since guests have no account.
- **Mesh size.** Best for small meetings, up to 6 people.
- **Tokens expire after 30 minutes** and there is no refresh flow yet, so a logged-in user whose token expires mid-call cannot rejoin after a drop.
- **No schema migrations yet.** Tables are created on startup, but changes to existing tables need manual `ALTER TABLE`.

## Roadmap

- [ ] "End meeting for everyone" button for the host
- [ ] Per-peer ICE restart when a single connection fails
- [ ] Token refresh
- [ ] Connection quality indicator
- [ ] Database migrations with Alembic
- [ ] Backend tests and CI

## License

MIT (add a `LICENSE` file).
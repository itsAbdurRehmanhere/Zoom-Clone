import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { createRoom } from "../rooms/roomsSlice";

export default function MeetingEnded() {
  const token = useSelector((state) => state.auth.token);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [error, setError] = useState(null);

  const startNew = async () => {
    const result = await dispatch(createRoom({ title: "Untitled meeting" }));
    if (createRoom.fulfilled.match(result)) {
      navigate(`/room/${result.payload.code}/lobby`);
    } else {
      setError(result.payload || "Could not create a meeting.");
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-900 p-6 text-center text-white">
      <h1 className="text-2xl font-semibold">This meeting has ended</h1>
      <p className="max-w-sm text-slate-400">
        Meetings last up to 1 hour. Create a new meeting if you want to continue.
      </p>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {token ? (
        <button onClick={startNew} className="rounded bg-blue-600 px-5 py-3 font-medium">
          Create a new meeting
        </button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-400">Log in or sign up to create one.</p>
          <div className="flex justify-center gap-3">
            <Link to="/login" className="rounded bg-blue-600 px-5 py-2">Log in</Link>
            <Link to="/signup" className="rounded bg-slate-700 px-5 py-2">Sign up</Link>
          </div>
        </div>
      )}

      <Link to="/" className="text-sm text-slate-400 hover:text-white">
        Back to home
      </Link>
    </div>
  );
}
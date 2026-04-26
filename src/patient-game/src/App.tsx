import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { GamePlayer } from '@/components/GamePlayer';
import { RotateHint } from '@/components/RotateHint';

function NoSession() {
  return (
    <div className="full-screen flex items-center justify-center bg-ink text-white p-8">
      <div className="bg-white/10 rounded-3xl p-8 max-w-md text-center">
        <h1 className="text-3xl mb-4">No session</h1>
        <p className="opacity-80 mb-6">
          The patient game runs at <code className="bg-black/40 px-2 py-1 rounded">/play/&lt;session-id&gt;</code>.
        </p>
        <Link
          to="/play/demo"
          className="inline-block bg-coral hover:bg-coral-dark text-white text-xl px-6 py-3 rounded-2xl"
        >
          Open demo session
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <RotateHint />
      <Routes>
        <Route path="/" element={<NoSession />} />
        <Route path="/play/:sessionId" element={<GamePlayer />} />
        <Route path="*" element={<NoSession />} />
      </Routes>
    </BrowserRouter>
  );
}

'use client';

import { useCallback, useState } from 'react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  useConnectionState,
  useRemoteParticipants,
} from '@livekit/components-react';
import { ConnectionState, type DisconnectReason } from 'livekit-client';
import { LocalTime } from '@/components/LocalTime';
import { useTranslation } from '@/contexts/LanguageContext';
import { type ConnectionLoss, lossFromReason, requestToken } from '@/lib/livekit-session';

type ListenerRoomProps = {
  listenerToken: string;
  wsUrl: string;
  roomTitle: string;
  guideName?: string;
  status: 'active' | 'ended' | 'expired';
  expiresAt: string;
};

function ActiveListener() {
  const isConnected = useConnectionState() === ConnectionState.Connected;
  const guides = useRemoteParticipants().filter((participant) => participant.identity.startsWith('guide-'));
  const isGuideSpeaking = guides.some((guide) => guide.isMicrophoneEnabled);
  const { t } = useTranslation();
  const { listenerRoom: l } = t;

  function statusText(): string {
    if (!isConnected) return l.connecting;
    if (guides.length === 0) return l.waitingForGuide;
    if (!isGuideSpeaking) return l.guideNotSpeaking;
    return l.connectedLive;
  }

  const isLive = isConnected && isGuideSpeaking;

  return (
    <>
      <RoomAudioRenderer />
      <div className="mt-8 rounded-2xl bg-white/10 p-5 ring-1 ring-white/10">
        <div className="flex items-center gap-3">
          <span className={`h-2.5 w-2.5 rounded-full ${isLive ? 'bg-green-400' : 'bg-yellow-400'}`} />
          <p className="font-semibold">{statusText()}</p>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-300">{isLive ? l.audioPlaying : l.keepPageOpen}</p>
        <StartAudio
          label={l.startListening}
          className="mt-4 w-full rounded-full bg-white px-5 py-4 text-sm font-semibold text-slate-950"
        />
      </div>
    </>
  );
}

export function ListenerRoom({ listenerToken, wsUrl, roomTitle, guideName, status, expiresAt }: ListenerRoomProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loss, setLoss] = useState<ConnectionLoss | null>(status === 'active' ? null : status);
  const { t } = useTranslation();
  const { listenerRoom: l } = t;

  // Clearing the token unmounts LiveKitRoom, so a finished session can never reconnect by itself.
  const endSession = useCallback((nextLoss: ConnectionLoss) => {
    setToken(null);
    setLoss(nextLoss);
  }, []);
  const handleDisconnected = useCallback(
    (reason?: DisconnectReason) => endSession(lossFromReason(reason)),
    [endSession],
  );
  const handleError = useCallback(() => endSession('dropped'), [endSession]);

  async function handleStart() {
    const result = await requestToken({ listenerToken, role: 'listener' });

    if ('token' in result) {
      setLoss(null);
      setToken(result.token);
    } else {
      setLoss(result.loss);
    }
  }

  const isClosed = loss === 'ended' || loss === 'expired';

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-white">
      <section className="mx-auto max-w-xl rounded-3xl bg-white/10 p-8 shadow-sm ring-1 ring-white/10">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-300">
          {l.tag}
        </p>
        <h1 className="mt-5 text-3xl font-bold">{roomTitle}</h1>
        {guideName && (
          <p className="mt-1 text-slate-300">
            {l.guide} {guideName}
          </p>
        )}
        <p className="mt-2 text-sm text-slate-400">
          {l.expiresAt} <LocalTime value={expiresAt} />
        </p>

        {isClosed && (
          <div className="mt-8 rounded-2xl bg-white/10 p-5 ring-1 ring-white/10">
            <p className="font-semibold">{loss === 'ended' ? l.roomEnded : l.roomExpired}</p>
            <p className="mt-2 text-sm text-slate-300">
              {loss === 'ended' ? l.guideClosedSession : l.sessionExpired}
            </p>
          </div>
        )}

        {!isClosed && !token && (
          <>
            <div className="mt-8 rounded-2xl bg-white/10 p-5 ring-1 ring-white/10">
              <p className="font-semibold">{loss ? l.connectionLost : l.putOnEarphones}</p>
              <p className="mt-2 text-sm leading-6 text-slate-300">{loss ? l.connectionLostHint : l.tapToJoin}</p>
            </div>
            <button
              onClick={handleStart}
              className="mt-8 w-full rounded-full bg-white px-5 py-4 text-sm font-bold text-slate-950"
            >
              {loss ? l.retry : l.startListening}
            </button>
          </>
        )}

        {token && (
          <LiveKitRoom
            serverUrl={wsUrl}
            token={token}
            connect
            audio={false}
            video={false}
            onDisconnected={handleDisconnected}
            onError={handleError}
          >
            <ActiveListener />
          </LiveKitRoom>
        )}
      </section>
    </main>
  );
}

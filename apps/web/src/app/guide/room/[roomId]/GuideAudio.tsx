'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LiveKitRoom,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
} from '@livekit/components-react';
import { ConnectionState, type DisconnectReason } from 'livekit-client';
import { endRoomAction } from './actions';
import { useTranslation } from '@/contexts/LanguageContext';
import { type ConnectionLoss, lossFromReason, requestToken } from '@/lib/livekit-session';

type GuideAudioProps = {
  roomId: string;
  guideToken: string;
  wsUrl: string;
};

type MicPermissionState = PermissionState | 'unsupported' | 'unknown';
type MicProblem =
  | 'micInsecureContext'
  | 'micUnsupportedBrowser'
  | 'micPermissionDenied'
  | 'micNotFound'
  | 'micNotReadable'
  | 'micAccessFailed';

function findMicProblem(): MicProblem | null {
  if (!window.isSecureContext) return 'micInsecureContext';
  if (!navigator.mediaDevices?.getUserMedia) return 'micUnsupportedBrowser';
  return null;
}

function explainMicError(error: unknown): MicProblem {
  const name = error instanceof Error ? error.name : String(error ?? '');

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'micPermissionDenied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'micNotFound';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'micNotReadable';
  return 'micAccessFailed';
}

function GuideControls() {
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const connectionState = useConnectionState();
  const [isRequestingMic, setIsRequestingMic] = useState(false);
  const [micError, setMicError] = useState<MicProblem | null>(null);
  const [micPermissionState, setMicPermissionState] = useState<MicPermissionState>('unknown');
  const permissionStatusRef = useRef<PermissionStatus | null>(null);
  const { t } = useTranslation();
  const { guideRoom: g } = t;

  const isConnected = connectionState === ConnectionState.Connected;
  const listenerCount = participants.filter((p) => p.identity.startsWith('listener-')).length;
  // Rendered only after a token was fetched, so window is always available here.
  const micProblem = findMicProblem() ?? micError;

  useEffect(() => {
    let isMounted = true;

    async function watchMicPermission() {
      try {
        const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (!isMounted) return;
        permissionStatusRef.current = status;
        setMicPermissionState(status.state);
        status.onchange = () => setMicPermissionState(status.state);
      } catch {
        if (isMounted) setMicPermissionState('unsupported');
      }
    }

    void watchMicPermission();

    return () => {
      isMounted = false;
      if (permissionStatusRef.current) {
        permissionStatusRef.current.onchange = null;
      }
    };
  }, []);

  function connectionLabel(): string {
    if (isConnected) return g.statusActive;
    if (connectionState === ConnectionState.Reconnecting) return g.statusReconnecting;
    if (connectionState === ConnectionState.SignalReconnecting) return g.statusReconnecting;
    return g.statusConnecting;
  }

  function permissionLabel(): string {
    if (micPermissionState === 'granted') return g.micPermissionGranted;
    if (micPermissionState === 'prompt') return g.micPermissionPrompt;
    if (micPermissionState === 'denied') return g.micPermissionDenied;
    if (micPermissionState === 'unsupported') return g.micPermissionUnsupported;
    return g.micPermissionUnknown;
  }

  function micButtonLabel(): string {
    if (isRequestingMic) return g.micRequesting;
    return isMicrophoneEnabled ? g.stopSpeaking : g.startSpeaking;
  }

  async function toggleMic() {
    setIsRequestingMic(true);
    setMicError(null);

    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch (error) {
      setMicError(explainMicError(error));
    } finally {
      setIsRequestingMic(false);
    }
  }

  return (
    <>
      <dl className="mt-6 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div>
          <dt className="text-xs text-slate-500">{g.status}</dt>
          <dd className="mt-1 text-sm font-semibold">{connectionLabel()}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">{g.listeners}</dt>
          <dd className="mt-1 text-sm font-semibold">{listenerCount}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">{g.microphone}</dt>
          <dd className="mt-1 text-sm font-semibold">{isMicrophoneEnabled ? g.micOn : g.micOff}</dd>
        </div>
      </dl>

      {micProblem && (
        <div className="mt-6 rounded-2xl bg-red-50 p-5 text-sm leading-6 text-red-700 ring-1 ring-red-200">
          <p className="font-semibold">{g[micProblem]}</p>
          <p className="mt-2">{g.micEnableHelp}</p>
        </div>
      )}

      <button
        onClick={toggleMic}
        disabled={!isConnected || isRequestingMic}
        className={`mt-6 w-full rounded-full px-5 py-4 text-sm font-semibold disabled:opacity-40 ${
          isMicrophoneEnabled
            ? 'bg-slate-950 text-white'
            : 'bg-slate-200 text-slate-800'
        }`}
      >
        {micButtonLabel()}
      </button>
      <p className="mt-2 text-center text-xs text-slate-500">{permissionLabel()}</p>
    </>
  );
}

function EndRoomButton({ roomId, guideToken }: { roomId: string; guideToken: string }) {
  const router = useRouter();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [endError, setEndError] = useState(false);
  const { t } = useTranslation();
  const { guideRoom: g } = t;

  async function handleEndRoom() {
    setIsEnding(true);
    setEndError(false);
    try {
      await endRoomAction(roomId, guideToken);
      router.push('/guide/create');
    } catch {
      setEndError(true);
      setIsEnding(false);
    }
  }

  if (!isConfirming) {
    return (
      <button
        onClick={() => setIsConfirming(true)}
        className="mt-6 w-full rounded-full border border-red-200 px-5 py-4 text-sm font-semibold text-red-700"
      >
        {g.endRoom}
      </button>
    );
  }

  return (
    <div className="mt-6 rounded-2xl bg-red-50 p-5 ring-1 ring-red-200">
      <p className="text-sm font-semibold text-red-700">{g.endRoomConfirm}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          onClick={() => setIsConfirming(false)}
          disabled={isEnding}
          className="rounded-full bg-white px-4 py-3 text-sm font-semibold text-slate-800 ring-1 ring-slate-200 disabled:opacity-40"
        >
          {g.cancel}
        </button>
        <button
          onClick={handleEndRoom}
          disabled={isEnding}
          className="rounded-full bg-red-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {isEnding ? g.ending : g.endRoom}
        </button>
      </div>
      {endError && <p role="alert" className="mt-3 text-sm text-red-700">{g.endRoomFailed}</p>}
    </div>
  );
}

export function GuideAudio({ roomId, guideToken, wsUrl }: GuideAudioProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loss, setLoss] = useState<ConnectionLoss | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { t } = useTranslation();
  const { guideRoom: g } = t;

  useEffect(() => {
    let isCurrent = true;

    void requestToken({ roomId, guideToken, role: 'guide' }).then((result) => {
      if (!isCurrent) return;
      if ('token' in result) setToken(result.token);
      else setLoss(result.loss);
    });

    return () => {
      isCurrent = false;
    };
  }, [roomId, guideToken, attempt]);

  // Clearing the token unmounts LiveKitRoom, so only the reconnect button starts a new session.
  const endSession = useCallback((nextLoss: ConnectionLoss) => {
    setToken(null);
    setLoss(nextLoss);
  }, []);
  const handleDisconnected = useCallback(
    (reason?: DisconnectReason) => endSession(lossFromReason(reason)),
    [endSession],
  );
  const handleError = useCallback(() => endSession('dropped'), [endSession]);

  function reconnect() {
    setLoss(null);
    setAttempt((current) => current + 1);
  }

  if (loss === 'ended' || loss === 'expired') {
    return (
      <div className="mt-8 rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200">
        <p className="font-semibold">{loss === 'ended' ? g.roomEnded : g.roomExpired}</p>
      </div>
    );
  }

  return (
    <>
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
          <GuideControls />
        </LiveKitRoom>
      )}

      {!token && !loss && <p className="mt-8 text-sm text-slate-400">{g.connectingToRoom}</p>}

      {loss && (
        <div role="alert" className="mt-6 rounded-2xl bg-red-50 p-5 ring-1 ring-red-200">
          <p className="text-sm font-semibold leading-6 text-red-700">
            {loss === 'openedElsewhere' ? g.openedElsewhere : g.connectionLost}
          </p>
          <button
            onClick={reconnect}
            className="mt-4 w-full rounded-full bg-slate-950 px-5 py-4 text-sm font-semibold text-white"
          >
            {g.reconnect}
          </button>
        </div>
      )}

      <EndRoomButton roomId={roomId} guideToken={guideToken} />
    </>
  );
}

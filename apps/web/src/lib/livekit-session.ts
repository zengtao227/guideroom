import { DisconnectReason } from 'livekit-client';

export type ConnectionLoss = 'dropped' | 'openedElsewhere' | 'ended' | 'expired';

export type TokenResult = { token: string } | { loss: ConnectionLoss };

export async function requestToken(params: Record<string, string>): Promise<TokenResult> {
  try {
    const res = await fetch(`/api/livekit-token?${new URLSearchParams(params).toString()}`);
    const data: { token?: string; status?: string } = await res.json();

    if (data.token) return { token: data.token };
    if (res.status === 404) return { loss: 'ended' };
    if (res.status === 410) return { loss: data.status === 'ended' ? 'ended' : 'expired' };
  } catch {
    // Offline: reported as a dropped connection below, so the user can retry.
  }

  return { loss: 'dropped' };
}

export function lossFromReason(reason?: DisconnectReason): ConnectionLoss {
  if (reason === DisconnectReason.ROOM_DELETED) return 'ended';
  if (reason === DisconnectReason.DUPLICATE_IDENTITY) return 'openedElsewhere';
  return 'dropped';
}

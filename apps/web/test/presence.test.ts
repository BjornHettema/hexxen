import { describe, expect, it } from 'vitest';
import type { RoomSnapshot } from '@hexxen/room';
import { playerPresence } from '../src/game/presence.ts';

function makeSnapshot(connected: string[]): RoomSnapshot {
  return {
    code: 'ABCD',
    hostId: 'u1',
    phase: 'playing',
    players: [
      { id: 'u1', ownerId: 'u1', name: 'Anna', color: '#e05a47', diceStyle: 'standard', pipStyle: 'pips', guest: false, left: false },
      { id: 'g1', ownerId: 'u1', name: 'Guest', color: '#4fa3e0', diceStyle: 'standard', pipStyle: 'pips', guest: true, left: false },
      { id: 'u2', ownerId: 'u2', name: 'Bas', color: '#6cc07a', diceStyle: 'standard', pipStyle: 'pips', guest: false, left: false },
      { id: 'g2', ownerId: 'u2', name: 'BasGuest', color: '#9b6ae0', diceStyle: 'standard', pipStyle: 'pips', guest: true, left: false },
      { id: 'u3', ownerId: 'u3', name: 'Cas', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', guest: false, left: true },
    ],
    table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: {}, direction: 'cw' },
    actions: [],
    pendingSeats: [],
    kicked: [],
    version: 1,
    undos: 0,
    createdAt: 1000,
    connected,
    hostOfflineSince: null,
    serverNow: 0,
  };
}

describe('playerPresence', () => {
  it('returns an empty map when snapshot is null', () => {
    expect(playerPresence(null, 'open', 'u1')).toEqual({});
  });

  it('marks disconnected owners and their guests offline and excludes left players', () => {
    const snap = makeSnapshot(['u1']);
    expect(playerPresence(snap, 'open', 'u1')).toEqual({
      u2: 'offline',
      g2: 'offline',
    });
  });

  it('marks local client players and guests reconnecting when socket is connecting or reconnecting', () => {
    const snap = makeSnapshot(['u2']);
    expect(playerPresence(snap, 'reconnecting', 'u1')).toEqual({
      u1: 'reconnecting',
      g1: 'reconnecting',
    });
    expect(playerPresence(snap, 'connecting', 'u1')).toEqual({
      u1: 'reconnecting',
      g1: 'reconnecting',
    });
  });

  it('returns empty map when all active owners are connected', () => {
    const snap = makeSnapshot(['u1', 'u2']);
    expect(playerPresence(snap, 'open', 'u1')).toEqual({});
  });

  it('tracks guest owner disconnect, reconnect, leave, and closed local socket', () => {
    const disconnected = makeSnapshot(['u1']);
    expect(playerPresence(disconnected, 'open', 'u1')).toEqual({ u2: 'offline', g2: 'offline' });

    const reconnected = makeSnapshot(['u1', 'u2']);
    expect(playerPresence(reconnected, 'open', 'u1')).toEqual({});

    const leftGuestSnap: RoomSnapshot = {
      ...reconnected,
      players: reconnected.players.map((p) => (p.id === 'u2' || p.id === 'g2' ? { ...p, left: true } : p)),
    };
    expect(playerPresence(leftGuestSnap, 'open', 'u1')).toEqual({});

    const closedLocal = makeSnapshot(['u2']);
    expect(playerPresence(closedLocal, 'closed', 'u1')).toEqual({ u1: 'offline', g1: 'offline' });
  });
});

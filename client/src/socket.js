import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API, getToken } from './auth';

let socket = null;
const watching = new Map(); // classroomId -> how many components are watching it

export function getSocket() {
  if (!socket) {
    socket = io(API.replace(/\/api\/?$/, ''), {
      transports: ['websocket', 'polling'], // falls back if the college Wi-Fi blocks websockets
      auth: (cb) => cb({ token: getToken() }), // admin token (if any) lets admins get live counts
      reconnectionDelayMax: 10000,
    });
    // join the rooms again on every connect, including after a reconnect
    socket.on('connect', () => {
      watching.forEach((_, cid) => socket.emit('watch', cid));
    });
  }
  return socket;
}

// the server reads the admin token only at connect time, so reconnect after logging in
export function refreshSocketAuth() {
  if (socket) {
    socket.disconnect();
    socket.connect();
  }
}

function watchClass(cid) {
  const s = getSocket();
  const n = (watching.get(cid) || 0) + 1;
  watching.set(cid, n);
  if (n === 1 && s.connected) s.emit('watch', cid);
}

function unwatchClass(cid) {
  const n = (watching.get(cid) || 1) - 1;
  if (n > 0) return watching.set(cid, n);
  watching.delete(cid);
  if (socket?.connected) socket.emit('unwatch', cid);
}

const EVENTS = ['quiz:changed', 'leaderboard:changed', 'quiz:expired', 'submission'];

// handlers: { 'quiz:changed', 'leaderboard:changed', 'quiz:expired', submission, resync }
export function useClassEvents(classroomId, handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!classroomId) return;
    const s = getSocket();

    const fns = {};
    EVENTS.forEach((name) => {
      fns[name] = (data) => ref.current[name]?.(data);
      s.on(name, fns[name]);
    });
    const resync = () => ref.current.resync?.(); // events missed while offline
    s.io.on('reconnect', resync);

    watchClass(classroomId);

    return () => {
      EVENTS.forEach((name) => s.off(name, fns[name]));
      s.io.off('reconnect', resync);
      unwatchClass(classroomId);
    };
  }, [classroomId]);
}

export function useSocketConnected() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const s = getSocket();
    const up = () => setOn(true);
    const down = () => setOn(false);
    s.on('connect', up);
    s.on('disconnect', down);
    setOn(s.connected);
    return () => {
      s.off('connect', up);
      s.off('disconnect', down);
    };
  }, []);
  return on;
}
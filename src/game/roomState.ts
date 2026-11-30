import type { Room } from "../types";

let current: Room | null = null;

export const getRoom = () => current;
export const setRoom = (room: Room | null) => {
  current = room;
};

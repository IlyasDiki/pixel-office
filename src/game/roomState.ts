import type { Room } from "../types";

let current: Room | null = null;
let editing = false;

export const getRoom = () => current;
export const setRoom = (room: Room | null) => {
    current = room;
};

export const isEditMode = () => editing;
export const setEditMode = (value: boolean) => {
    editing = value;
};

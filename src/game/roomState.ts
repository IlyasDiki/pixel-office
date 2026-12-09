import type { Room } from "../types";

let current: Room | null = null;
let editing = false;
let selectedSeatId: number | null = null;

export const getRoom = () => current;
export const setRoom = (room: Room | null) => {
    current = room;
};

export const isEditMode = () => editing;
export const setEditMode = (value: boolean) => {
    editing = value;
};

export const getSelectedSeatId = () => selectedSeatId;
export const setSelectedSeatId = (id: number | null) => {
    selectedSeatId = id;
};

let selectedDecorId: number | null = null;

export const getSelectedDecorId = () => selectedDecorId;
export const setSelectedDecorId = (id: number | null) => {
    selectedDecorId = id;
};

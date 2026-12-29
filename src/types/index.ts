export type Status = "at_desk" | "meeting" | "break" | "focus" | "wfh";

export interface PresenceEntry {
    userId: string;
    name: string;
    status: Status;
    seatLabel: string;
    x: number;
    y: number;
    color: number; // warna baju, format 0xRRGGBB
    skin?: number;
    hair?: number;
    hairStyle?: number;
    checkedInAt: string;
}

export interface Room {
    id: number;
    name: string;
    width: number;
    height: number;
}

export interface SeatRow {
    id: number;
    label: string;
    x: number;
    y: number;
}

export interface AvatarLook {
    shirt: string; // format '#rrggbb'
    skin: string;
    hair: string;
    hairStyle: number; // 0..3
}

export interface LogRow {
    id: number;
    userId: string;
    name: string;
    room: string | null;
    seat: string | null;
    isWfh: boolean;
    checkedIn: string; // ISO
    checkedOut: string; // ISO
}

export interface DecorRow {
    id: number;
    kind: string;
    x: number;
    y: number;
    flip: boolean;
}

export type PlanKind = 'office' | 'wfh' | 'off';

export interface PlanRow {
    userId: string;
    name: string;
    date: string; // 'YYYY-MM-DD'
    kind: PlanKind;
}

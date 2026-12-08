import { randomInt } from "crypto";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

const part = (length) =>
  Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join("");

export const generateRoomCode = () => `${part(3)}-${part(4)}-${part(3)}`;
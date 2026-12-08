import argon2 from "argon2";

export const hashPassword = (password) => argon2.hash(password);

export const verifyPassword = (password, hash) => argon2.verify(hash, password);
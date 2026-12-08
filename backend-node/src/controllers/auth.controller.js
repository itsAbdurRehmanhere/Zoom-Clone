import { User } from "../models/User.js";
import { serializeUser } from "../serializers/user.serializer.js";
import { hashPassword, verifyPassword } from "../services/password.service.js";
import { signToken } from "../services/token.service.js";

export async function signup(req, res) {
  const { name, email, password } = req.body;

  if (await User.exists({ email: email.toLowerCase() })) {
    return res.status(409).json({ detail: "Email already registered" });
  }

  let user;
  try {
    user = await User.create({ name, email, passwordHash: await hashPassword(password) });
  } catch (err) {
    // two signups at the same moment: the unique index catches the second one
    if (err.code === 11000) {
      return res.status(409).json({ detail: "Email already registered" });
    }
    throw err;
  }

  res.status(201).json({ access_token: signToken(user.id), user: serializeUser(user) });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return res.status(401).json({ detail: "Invalid email or Password" });
  }

  res.json({ access_token: signToken(user.id), user: serializeUser(user) });
}

export function me(req, res) {
  res.json(serializeUser(req.user));
}
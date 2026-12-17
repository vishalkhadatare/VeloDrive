import { User, toPublicUser } from "../models/User.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  hashPassword,
  readBearerPayload,
  signToken,
  verifyPassword,
} from "../utils/authToken.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/i;
const ALLOWED_ROLES = new Set(["Personal", "Developer", "Administrator", "Power User"]);

/**
 * Registers a new VeloDrive account in MongoDB and returns a signed session token + full profile.
 */
export async function signUpHandler(req, res) {
  const {
    fullName = "",
    username = "",
    email = "",
    phone = "",
    accountRole = "Personal",
    location = "",
    bio = "",
    password = "",
  } = req.body || {};

  const cleanName = String(fullName).trim();
  const cleanUser = String(username).trim().toLowerCase();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanPhone = String(phone).trim();
  const cleanLocation = String(location).trim();
  const cleanBio = String(bio).trim();
  const cleanRole = ALLOWED_ROLES.has(accountRole) ? accountRole : "Personal";

  if (cleanName.length < 2) {
    throw new AppError("Full name must be at least 2 characters.", 400);
  }
  if (!USERNAME_RE.test(cleanUser)) {
    throw new AppError(
      "Username must be 3-32 characters using letters, numbers, underscores, dots, or hyphens.",
      400
    );
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    throw new AppError("Please enter a valid email address.", 400);
  }
  if (typeof password !== "string" || password.length < 6) {
    throw new AppError("Password must be at least 6 characters long.", 400);
  }

  const existing = await User.findOne({
    $or: [{ email: cleanEmail }, { username: cleanUser }],
  }).lean();

  if (existing) {
    const conflictField = existing.email === cleanEmail ? "email" : "username";
    throw new AppError(`An account with this ${conflictField} already exists.`, 409);
  }

  const created = await User.create({
    fullName: cleanName,
    username: cleanUser,
    email: cleanEmail,
    phone: cleanPhone,
    accountRole: cleanRole,
    location: cleanLocation,
    bio: cleanBio,
    passwordHash: hashPassword(password),
    lastLoginAt: new Date(),
  });

  const user = toPublicUser(created);
  const token = signToken({ userId: user.id, email: user.email, username: user.username });
  res.status(201).json({ token, user });
}

/**
 * Authenticates an existing user by email or username and returns a session token + profile.
 */
export async function signInHandler(req, res) {
  const { identifier = "", password = "" } = req.body || {};
  const cleanId = String(identifier).trim().toLowerCase();

  if (!cleanId || typeof password !== "string" || !password) {
    throw new AppError("Email/username and password are required.", 400);
  }

  const doc = await User.findOne({
    $or: [{ email: cleanId }, { username: cleanId }],
  }).select("+passwordHash");

  if (!doc || !verifyPassword(password, doc.passwordHash)) {
    throw new AppError("Invalid credentials. Check your email/username and password.", 401);
  }

  doc.lastLoginAt = new Date();
  await doc.save();

  const user = toPublicUser(doc);
  const token = signToken({ userId: user.id, email: user.email, username: user.username });
  res.json({ token, user });
}

/**
 * Returns the currently signed-in user's full MongoDB profile from their Bearer token.
 */
export async function getMeHandler(req, res) {
  const payload = readBearerPayload(req);
  if (!payload?.userId) {
    throw new AppError("Authentication required.", 401);
  }
  const doc = await User.findById(payload.userId).lean();
  if (!doc) {
    throw new AppError("Account no longer exists.", 401);
  }
  res.json({ user: toPublicUser(doc) });
}

/**
 * Updates editable account profile details in MongoDB for the authenticated user.
 */
export async function updateProfileHandler(req, res) {
  const payload = readBearerPayload(req);
  if (!payload?.userId) {
    throw new AppError("Authentication required.", 401);
  }
  const {
    fullName,
    phone,
    accountRole,
    location,
    bio,
  } = req.body || {};

  const updates = {};
  if (fullName !== undefined) {
    const cleanName = String(fullName).trim();
    if (cleanName.length < 2) {
      throw new AppError("Full name must be at least 2 characters.", 400);
    }
    updates.fullName = cleanName;
  }
  if (phone !== undefined) updates.phone = String(phone).trim();
  if (location !== undefined) updates.location = String(location).trim();
  if (bio !== undefined) updates.bio = String(bio).trim();
  if (accountRole !== undefined && ALLOWED_ROLES.has(accountRole)) {
    updates.accountRole = accountRole;
  }

  const doc = await User.findByIdAndUpdate(
    payload.userId,
    { $set: updates },
    { new: true, runValidators: true }
  ).lean();

  if (!doc) {
    throw new AppError("Account no longer exists.", 404);
  }
  res.json({ user: toPublicUser(doc) });
}

'use strict';

const crypto = require('crypto');

const SCRYPT_KEYLEN = 64;

function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 4) {
    throw new Error('Password must be at least 4 characters long.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const original = Buffer.from(originalHex, 'hex');
  const derived = crypto.scryptSync(password, salt, original.length);
  if (original.length !== derived.length) return false;
  return crypto.timingSafeEqual(original, derived);
}

class AuthManager {
  constructor() {
    this.currentUser = null;
  }

  login(db, username, password) {
    if (!username || !password) {
      throw new Error('Username and password are required.');
    }
    const user = db.prepare(
      'SELECT id, username, full_name, password_hash, role, is_active FROM users WHERE username = ?'
    ).get(username.trim());

    if (!user || !user.is_active) {
      throw new Error('Invalid username or password.');
    }
    if (!verifyPassword(password, user.password_hash)) {
      throw new Error('Invalid username or password.');
    }

    this.currentUser = {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role
    };
    return { ...this.currentUser };
  }

  logout() {
    this.currentUser = null;
    return true;
  }

  getCurrentUser() {
    return this.currentUser ? { ...this.currentUser } : null;
  }

  requireAuth() {
    if (!this.currentUser) {
      throw new Error('Authentication required. Please sign in.');
    }
    return this.currentUser;
  }

  requireRole(allowedRoles) {
    const user = this.requireAuth();
    if (!allowedRoles.includes(user.role)) {
      throw new Error('Access denied: insufficient permissions for this action.');
    }
    return user;
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  AuthManager
};

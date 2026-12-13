// Preview-only accounts stay in memory for the current page session. Browser
// storage is readable by any script running on the origin and must not contain
// password verifiers or cached identity objects.
const demoUsersByEmail = new Map();

export function readDemoUsers() {
  return [...demoUsersByEmail.values()];
}

export function writeDemoUsers(users) {
  demoUsersByEmail.clear();
  if (!Array.isArray(users)) return;

  for (const item of users) {
    if (
      !item
      || typeof item !== 'object'
      || typeof item.email !== 'string'
      || typeof item.passwordSalt !== 'string'
      || typeof item.passwordHash !== 'string'
    ) {
      continue;
    }

    const { password: _plaintextPassword, ...safeUser } = item;
    demoUsersByEmail.set(safeUser.email, safeUser);
  }
}

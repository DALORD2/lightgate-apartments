const path = require("path");
const readline = require("readline");
const crypto = require("crypto");
const { hashPassword } = require("../auth/tokens");
const { createAdminRepository } = require("../auth/admin-repository");

let pool;

function promptSecret(label) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error(
      "Run this command in an interactive terminal to enter the password securely.",
    );
  }

  return new Promise((resolve, reject) => {
    let value = "";
    process.stdout.write(label);
    input.setRawMode(true);
    input.setEncoding("utf8");
    input.resume();

    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener("data", onData);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Admin setup cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u0008" || character === "\u007f") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        if (character >= " ") {
          value += character;
          process.stdout.write("*");
        }
      }
    };

    input.on("data", onData);
  });
}

async function main() {
  require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
  require("../config/env").validateEnv();

  ({ pool } = require("../config/db"));
  const interface_ = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const email = (
    await new Promise((resolve) =>
      interface_.question("First admin email: ", resolve),
    )
  )
    .trim()
    .toLowerCase();
  interface_.close();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  const password = await promptSecret("Password (minimum 12 characters): ");
  if (
    Buffer.byteLength(password, "utf8") < 12 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    throw new Error("Password must be between 12 and 72 bytes.");
  }
  const confirmation = await promptSecret("Confirm password: ");
  if (password !== confirmation) throw new Error("Passwords do not match.");

  const repository = createAdminRepository(pool);
  const created = await repository.createFirstAdmin({
    id: crypto.randomUUID(),
    email,
    passwordHash: await hashPassword(password),
  });
  if (!created) {
    throw new Error(
      "An admin account already exists. Sign in and invite additional admins.",
    );
  }

  console.log(
    "First admin created. Sign in and complete authenticator setup to activate access.",
  );
}

main()
  .catch((error) => {
    console.error(`Admin bootstrap failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (pool) await pool.end();
  });

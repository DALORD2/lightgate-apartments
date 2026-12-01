require("dotenv").config({
  path: require("path").resolve(__dirname, "../../.env"),
});
const { validateEnv } = require("./config/env");

let env;
try {
  env = validateEnv();
} catch (error) {
  console.error(`Startup configuration error: ${error.message}`);
  process.exit(1);
}

const { pool } = require("./config/db");
const { createBookingRepository } = require("./bookings/booking-repository");
const bookingRepository = createBookingRepository(pool);
const cleanupExpiredBookings = async () => {
  try {
    const deletedCount = await bookingRepository.deleteExpired();
    if (deletedCount > 0) {
      console.info(`Deleted ${deletedCount} expired booking request(s).`);
    }
  } catch (error) {
    console.error("Booking retention cleanup failed.", error);
  }
};
void cleanupExpiredBookings();
const retentionCleanupTimer = setInterval(
  cleanupExpiredBookings,
  24 * 60 * 60 * 1000,
);
retentionCleanupTimer.unref();

const { createApp } = require("./app");

const app = createApp({ bookingRepository });
app.listen(Number(env.PORT), () => {
  console.log(`Server listening on port ${env.PORT}`);
});

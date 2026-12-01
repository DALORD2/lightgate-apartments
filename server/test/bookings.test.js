const request = require("supertest");
const { createApp } = require("../src/app");
const { signToken } = require("../src/auth/tokens");

function createMemoryBookingRepository() {
  const bookings = [];

  return {
    bookings,
    async createBooking(booking) {
      const saved = { ...booking, created_at: new Date().toISOString() };
      bookings.push(saved);
      return saved;
    },
    async listRecent({ limit, offset }) {
      const page = bookings.slice(offset, offset + limit + 1);
      return {
        bookings: page.slice(0, limit),
        hasMore: page.length > limit,
      };
    },
    async acceptBooking({ id, paymentAmount, paymentInstructions }) {
      const booking = bookings.find((entry) => entry.id === id);
      if (!booking) return { status: "not_found" };
      if (booking.status === "accepted") return { status: "already_accepted" };
      Object.assign(booking, {
        status: "accepted",
        accepted_at: new Date().toISOString(),
        payment_amount: paymentAmount,
        payment_instructions: paymentInstructions,
      });
      return { status: "accepted", booking };
    },
  };
}

describe("booking requests", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.FRONTEND_URL = "http://localhost:5173";
    process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough";
    process.env.JWT_EXPIRES_IN = "15m";
  });

  it("saves a valid public booking request", async () => {
    const repository = createMemoryBookingRepository();
    const app = createApp({ bookingRepository: repository });
    const response = await request(app).post("/api/bookings").send({
      name: "Guest Name",
      phone: "+234 801 234 5678",
      checkin: "2030-01-10",
      checkout: "2030-01-12",
      guests: 2,
      note: "Late arrival",
    });

    expect(response.status).toBe(201);
    expect(response.body.retentionDays).toBe(90);
    expect(repository.bookings).toHaveLength(1);
    expect(repository.bookings[0]).toMatchObject({
      guestName: "Guest Name",
      guestPhone: "+234 801 234 5678",
      checkinDate: "2030-01-10",
      checkoutDate: "2030-01-12",
      guestCount: 2,
      note: "Late arrival",
    });
  });

  it("rejects an invalid stay before storing it", async () => {
    const repository = createMemoryBookingRepository();
    const response = await request(createApp({ bookingRepository: repository }))
      .post("/api/bookings")
      .send({
        name: "Guest Name",
        phone: "08012345678",
        checkin: "2030-01-10",
        checkout: "2030-01-10",
        guests: 2,
        note: "",
      });

    expect(response.status).toBe(400);
    expect(repository.bookings).toHaveLength(0);
  });

  it("requires admin authentication to list booking requests", async () => {
    const booking = {
      id: "booking-id",
      guest_name: "Guest Name",
      guest_phone: "08012345678",
      checkin_date: "2030-01-10",
      checkout_date: "2030-01-12",
      guest_count: 2,
      note: "",
      created_at: new Date().toISOString(),
    };
    const bookingRepository = {
      async listRecent() {
        return { bookings: [booking], hasMore: false };
      },
    };
    const app = createApp({ bookingRepository });

    const unauthorized = await request(app).get("/api/admin/bookings");
    expect(unauthorized.status).toBe(401);

    const token = signToken({
      sub: "admin-id",
      roles: ["admin"],
      purpose: "session",
    });
    const authorized = await request(app)
      .get("/api/admin/bookings")
      .set("Cookie", `lightgate_admin_session=${token}`);

    expect(authorized.status).toBe(200);
    expect(authorized.body).toEqual({ bookings: [booking], hasMore: false });
  });

  it("accepts a booking once and stores payment details for its WhatsApp message", async () => {
    const repository = createMemoryBookingRepository();
    const id = "cfbbf43c-87d1-4f5c-9727-ef99f191c407";
    repository.bookings.push({
      id,
      guest_name: "Guest Name",
      guest_phone: "08012345678",
      checkin_date: "2030-01-10",
      checkout_date: "2030-01-12",
      guest_count: 2,
      note: "",
      created_at: new Date().toISOString(),
      status: "pending",
      accepted_at: null,
      payment_amount: null,
      payment_instructions: null,
    });
    const app = createApp({ bookingRepository: repository });
    const token = signToken({
      sub: "admin-id",
      roles: ["admin"],
      purpose: "session",
    });
    const accept = () =>
      request(app)
        .patch(`/api/admin/bookings/${id}/accept`)
        .set("Cookie", `lightgate_admin_session=${token}`)
        .send({
          paymentAmount: "125000.50",
          paymentInstructions: "Transfer to Lightgate Apartments, 0123456789",
        });

    const unauthorized = await request(app)
      .patch(`/api/admin/bookings/${id}/accept`)
      .send({
        paymentAmount: "125000.50",
        paymentInstructions: "Transfer to Lightgate Apartments, 0123456789",
      });
    expect(unauthorized.status).toBe(401);

    const accepted = await accept();
    expect(accepted.status).toBe(200);
    expect(accepted.body.booking).toMatchObject({
      status: "accepted",
      payment_amount: "125000.50",
      payment_instructions: "Transfer to Lightgate Apartments, 0123456789",
    });

    const duplicate = await accept();
    expect(duplicate.status).toBe(409);
    expect(repository.bookings[0].status).toBe("accepted");
  });

  it("rejects invalid payment details without accepting the booking", async () => {
    const repository = createMemoryBookingRepository();
    const id = "cfbbf43c-87d1-4f5c-9727-ef99f191c407";
    repository.bookings.push({ id, status: "pending" });
    const token = signToken({
      sub: "admin-id",
      roles: ["admin"],
      purpose: "session",
    });
    const response = await request(createApp({ bookingRepository: repository }))
      .patch(`/api/admin/bookings/${id}/accept`)
      .set("Cookie", `lightgate_admin_session=${token}`)
      .send({ paymentAmount: "0", paymentInstructions: "x" });

    expect(response.status).toBe(400);
    expect(repository.bookings[0].status).toBe("pending");
  });
});

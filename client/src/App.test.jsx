import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api";
import App from "./App";

vi.mock("./api", () => ({ apiRequest: vi.fn() }));

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("App", () => {
  it("shows the original Lightgate Apartments homepage", () => {
    render(<App />);
    expect(screen.getByText(/Space to settle/)).toBeInTheDocument();
    expect(
      screen.getByText("Thoughtful stays in Ikate, Lekki"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Admin sign in" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("shows the original Lightgate gallery videos", () => {
    const { container } = render(<App />);
    const gallery = container.querySelector("#gallery");

    expect(gallery.querySelectorAll("video source")).toHaveLength(2);
    expect(
      gallery.querySelector('source[src="videos/lightgate-stay.mp4"]'),
    ).toBeInTheDocument();
    expect(
      gallery.querySelector('source[src="videos/lightgate-room-tour.mp4"]'),
    ).toBeInTheDocument();
    expect(gallery.querySelectorAll(".gallery-photo img")).toHaveLength(2);
    expect(
      gallery.querySelector('img[src="assets/apartment-lounge.png"]'),
    ).toBeInTheDocument();
    expect(
      gallery.querySelector('img[src="assets/living-room.jpg"]'),
    ).toBeInTheDocument();
  });

  it("plays the supplied reel in the stay feature", () => {
    const { container } = render(<App />);
    const featuredVideo = container.querySelector("#stay video");

    expect(
      featuredVideo.querySelector(
        'source[src="videos/lightgate-soft-lighting.mp4"]',
      ),
    ).toBeInTheDocument();
    expect(featuredVideo).toHaveAttribute(
      "poster",
      "assets/lightgate-soft-lighting.jpg",
    );
  });

  it("clears checkout validation after the guest corrects their dates", () => {
    const { container } = render(<App />);
    const form = container.querySelector("#booking-form");
    const checkin = container.querySelector("#checkin");
    const checkout = container.querySelector("#checkout");

    fireEvent.change(checkin, { target: { value: "2030-01-10" } });
    fireEvent.change(checkout, { target: { value: "2030-01-10" } });
    fireEvent.change(container.querySelector('input[name="name"]'), {
      target: { value: "Guest" },
    });
    fireEvent.change(container.querySelector('input[name="phone"]'), {
      target: { value: "08000000000" },
    });
    vi.spyOn(form, "reportValidity").mockReturnValue(true);
    const setCustomValidity = vi.spyOn(checkout, "setCustomValidity");

    fireEvent.submit(form);
    expect(setCustomValidity).toHaveBeenCalledWith(
      "Check-out must be after check-in.",
    );

    fireEvent.change(checkout, { target: { value: "2030-01-11" } });
    expect(setCustomValidity).toHaveBeenLastCalledWith("");
  });

  it("saves booking details before offering WhatsApp follow-up", async () => {
    apiRequest.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ retentionDays: 90 }),
    });
    const { container } = render(<App />);
    const form = container.querySelector("#booking-form");

    fireEvent.change(container.querySelector("#checkin"), {
      target: { value: "2030-01-10" },
    });
    fireEvent.change(container.querySelector("#checkout"), {
      target: { value: "2030-01-12" },
    });
    fireEvent.change(container.querySelector('input[name="name"]'), {
      target: { value: "Guest Name" },
    });
    fireEvent.change(container.querySelector('input[name="phone"]'), {
      target: { value: "08012345678" },
    });
    vi.spyOn(form, "reportValidity").mockReturnValue(true);

    fireEvent.submit(form);

    expect(
      await screen.findByText(/Your request is saved for 90 days/i),
    ).toBeInTheDocument();
    expect(container.querySelector("#form-result")).toHaveClass("is-success");
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/bookings",
      expect.objectContaining({ method: "POST" }),
    );
    expect(
      container.querySelector("#whatsapp-continue").getAttribute("href"),
    ).toContain("https://wa.me/2348103842476");
  });

  it("shows invite-only admin signup on its route", async () => {
    apiRequest.mockResolvedValue({ status: 401 });
    window.history.pushState({}, "", "/admin/signup?invite=invitation-token");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Create your admin account" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Invited email")).toBeInTheDocument();
    window.history.pushState({}, "", "/");
  });

  it("shows the protected admin dashboard for an authenticated admin", async () => {
    apiRequest
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ admin: { email: "admin@lightgate.test" } }),
      })
      .mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({ bookings: [], hasMore: false }),
      });
    window.history.pushState({}, "", "/admin");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Recent booking requests")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "No booking requests yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Requests submitted through the website/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Admin navigation")).toBeInTheDocument();
    expect(screen.getByText("Invite an administrator")).toBeInTheDocument();

    window.history.pushState({}, "", "/");
  });

  it("renders saved booking dates returned by PostgreSQL", async () => {
    apiRequest
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ admin: { email: "admin@lightgate.test" } }),
      })
      .mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({
          bookings: [
            {
              id: "booking-id",
              guest_name: "Guest Name",
              guest_phone: "08012345678",
              checkin_date: "2030-01-10T00:00:00.000Z",
              checkout_date: "2030-01-12T00:00:00.000Z",
              guest_count: 2,
              note: "Late arrival",
              created_at: "2030-01-01T10:00:00.000Z",
              status: "pending",
              accepted_at: null,
              payment_amount: null,
              payment_instructions: null,
            },
          ],
          hasMore: false,
        }),
      });
    window.history.pushState({}, "", "/admin");

    const { container } = render(<App />);

    expect(await screen.findByText("Guest Name")).toBeInTheDocument();
    const stayCell = container.querySelector(
      ".admin-bookings-table tbody tr td:nth-child(2)",
    );
    expect(stayCell.textContent).toContain("10 Jan 2030");
    expect(stayCell.textContent).toContain("12 Jan 2030");
    expect(screen.getByText("Note: Late arrival")).toBeInTheDocument();
  });

  it("accepts a booking and prepares a WhatsApp payment message", async () => {
    const booking = {
      id: "booking-id",
      guest_name: "Guest Name",
      guest_phone: "08012345678",
      checkin_date: "2030-01-10T00:00:00.000Z",
      checkout_date: "2030-01-12T00:00:00.000Z",
      guest_count: 2,
      note: "",
      created_at: "2030-01-01T10:00:00.000Z",
      status: "pending",
      accepted_at: null,
      payment_amount: null,
      payment_instructions: null,
    };
    apiRequest
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ admin: { email: "admin@lightgate.test" } }),
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ bookings: [booking], hasMore: false }),
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({
          booking: {
            id: booking.id,
            status: "accepted",
            accepted_at: "2030-01-02T10:00:00.000Z",
            payment_amount: "125000.50",
            payment_instructions:
              "Example Bank, Lightgate Apartments, 0123456789",
          },
        }),
      });
    window.history.pushState({}, "", "/admin");

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Accept booking" }),
    );
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), {
      target: { value: "125000.50" },
    });
    fireEvent.change(screen.getByLabelText("Payment details"), {
      target: {
        value: "Example Bank, Lightgate Apartments, 0123456789",
      },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Accept & prepare message" }),
    );

    const whatsappLink = await screen.findByRole("link", {
      name: "Open payment message",
    });
    const url = new URL(whatsappLink.href);
    const message = url.searchParams.get("text");
    expect(url.pathname).toBe("/2348012345678");
    expect(message).toContain("Hello Guest Name");
    expect(message).toContain("NGN 125,000.50");
    expect(message).toContain("Example Bank, Lightgate Apartments, 0123456789");
    expect(apiRequest).toHaveBeenLastCalledWith(
      `/api/admin/bookings/${booking.id}/accept`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          paymentAmount: "125000.50",
          paymentInstructions: "Example Bank, Lightgate Apartments, 0123456789",
        }),
      }),
    );
  });
});

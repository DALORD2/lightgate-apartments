import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import "./AdminDashboard.css";

const BOOKING_PAGE_SIZE = 50;

async function fetchBookingPage(offset, signal) {
  const response = await apiRequest(
    `/api/admin/bookings?limit=${BOOKING_PAGE_SIZE}&offset=${offset}`,
    { signal },
  );
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid booking list.");
  }

  if (!response.ok)
    throw new Error(data.error || "Could not load booking requests.");
  if (!Array.isArray(data.bookings) || typeof data.hasMore !== "boolean") {
    throw new Error("The server returned an invalid booking list.");
  }
  return data;
}

function formatBookingDate(value) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatReceivedDate(value) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getWhatsAppNumber(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `234${digits.slice(1)}`;
  return digits;
}

function getPaymentWhatsAppUrl(booking) {
  const amount = Number(booking.payment_amount).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const message = [
    `Hello ${booking.guest_name}, Lightgate Apartments has accepted your reservation request.`,
    "",
    `Check-in: ${formatBookingDate(booking.checkin_date)}`,
    `Check-out: ${formatBookingDate(booking.checkout_date)}`,
    `Guests: ${booking.guest_count}`,
    "",
    `To confirm your reservation, please pay NGN ${amount} using these details:`,
    booking.payment_instructions,
    "",
    "Please reply to this message with your payment confirmation. Thank you.",
  ].join("\n");
  return `https://wa.me/${getWhatsAppNumber(booking.guest_phone)}?text=${encodeURIComponent(message)}`;
}

function AdminDashboard({
  admin,
  recoveryCodes,
  onCopyRecoveryCodes,
  onDismissRecoveryCodes,
  inviteEmail,
  onInviteEmailChange,
  inviteUrl,
  onInvite,
  onCopyInvitation,
  onLogout,
  busy,
  error,
  notice,
}) {
  const [bookings, setBookings] = useState([]);
  const [bookingsOffset, setBookingsOffset] = useState(0);
  const [bookingsHasMore, setBookingsHasMore] = useState(false);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsLoadingMore, setBookingsLoadingMore] = useState(false);
  const [bookingsError, setBookingsError] = useState("");
  const [bookingsRefresh, setBookingsRefresh] = useState(0);
  const [paymentFormBookingId, setPaymentFormBookingId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [acceptingBookingId, setAcceptingBookingId] = useState("");
  const date = new Intl.DateTimeFormat("en-NG", { dateStyle: "long" }).format(
    new Date(),
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadBookings() {
      try {
        const result = await fetchBookingPage(0, controller.signal);
        if (active) {
          setBookings(result.bookings);
          setBookingsOffset(result.bookings.length);
          setBookingsHasMore(result.hasMore);
        }
      } catch (requestError) {
        if (active && requestError.name !== "AbortError") {
          setBookingsError(requestError.message);
        }
      } finally {
        if (active) setBookingsLoading(false);
      }
    }

    loadBookings();
    return () => {
      active = false;
      controller.abort();
    };
  }, [bookingsRefresh]);

  function refreshBookings() {
    setBookingsLoading(true);
    setBookingsError("");
    setBookingsRefresh((value) => value + 1);
  }

  async function loadMoreBookings() {
    setBookingsLoadingMore(true);
    setBookingsError("");
    try {
      const result = await fetchBookingPage(bookingsOffset);
      setBookings((current) => [...current, ...result.bookings]);
      setBookingsOffset((current) => current + result.bookings.length);
      setBookingsHasMore(result.hasMore);
    } catch (requestError) {
      setBookingsError(requestError.message);
    } finally {
      setBookingsLoadingMore(false);
    }
  }

  function openPaymentForm(booking) {
    setPaymentFormBookingId(booking.id);
    setPaymentAmount("");
    setPaymentInstructions("");
    setPaymentError("");
  }

  async function acceptBooking(event, booking) {
    event.preventDefault();
    setAcceptingBookingId(booking.id);
    setPaymentError("");
    try {
      const response = await apiRequest(
        `/api/admin/bookings/${booking.id}/accept`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentAmount, paymentInstructions }),
        },
      );
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error("The server returned an invalid response.");
      }
      if (!response.ok) {
        throw new Error(data.error || "Could not accept this booking.");
      }
      if (!data.booking || data.booking.status !== "accepted") {
        throw new Error("The server did not confirm the booking acceptance.");
      }

      setBookings((current) =>
        current.map((item) =>
          item.id === booking.id ? { ...item, ...data.booking } : item,
        ),
      );
      setPaymentFormBookingId("");
    } catch (requestError) {
      setPaymentError(requestError.message);
    } finally {
      setAcceptingBookingId("");
    }
  }

  return (
    <div className="admin-dashboard">
      <aside className="admin-sidebar">
        <a
          className="admin-dashboard-brand"
          href="/"
          aria-label="Lightgate Apartments home"
        >
          <span className="admin-dashboard-monogram">
            L<span>G</span>
          </span>
          <span>
            LIGHTGATE<small>APARTMENTS</small>
          </span>
        </a>

        <p className="admin-sidebar-label">WORKSPACE</p>
        <nav className="admin-dashboard-nav" aria-label="Admin navigation">
          <a className="is-active" href="#overview">
            <span aria-hidden="true">01</span> Overview
          </a>
          <a href="#bookings">
            <span aria-hidden="true">02</span> Bookings
          </a>
          <a href="#team">
            <span aria-hidden="true">03</span> Admin team
          </a>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-avatar" aria-hidden="true">
            {admin.email.slice(0, 1).toUpperCase()}
          </div>
          <div className="admin-sidebar-account">
            <strong title={admin.email}>{admin.email}</strong>
            <span>Administrator</span>
          </div>
          <button
            className="admin-sidebar-signout"
            type="button"
            onClick={onLogout}
            disabled={busy}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="admin-dashboard-main">
        <header className="admin-dashboard-header">
          <div>
            <p className="admin-dashboard-eyebrow">
              LIGHTGATE APARTMENTS <span>/</span> ADMIN
            </p>
            <h1 id="overview">Overview</h1>
            <p className="admin-dashboard-subtitle">
              Welcome back, {admin.email}. Here is your workspace at a glance.
            </p>
          </div>
          <div className="admin-dashboard-header-actions">
            <span className="admin-dashboard-date">{date}</span>
            <a href="/" target="_blank" rel="noreferrer">
              View website
            </a>
          </div>
        </header>

        {error && (
          <p className="admin-dashboard-message is-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="admin-dashboard-message is-notice" role="status">
            {notice}
          </p>
        )}

        {recoveryCodes.length > 0 && (
          <section className="admin-recovery-panel" aria-label="Recovery codes">
            <div>
              <p className="admin-dashboard-eyebrow">SAVE THESE CODES</p>
              <h2>Authenticator recovery codes</h2>
              <p>
                These are shown only once. Keep them somewhere private in case
                you lose access to your authenticator.
              </p>
              <ul>
                {recoveryCodes.map((recoveryCode) => (
                  <li key={recoveryCode}>{recoveryCode}</li>
                ))}
              </ul>
            </div>
            <div className="admin-recovery-actions">
              <button
                className="admin-dashboard-button is-primary"
                type="button"
                onClick={onCopyRecoveryCodes}
              >
                Copy recovery codes
              </button>
              <button
                className="admin-dashboard-button is-quiet"
                type="button"
                onClick={onDismissRecoveryCodes}
              >
                I have saved them
              </button>
            </div>
          </section>
        )}

        <section className="admin-dashboard-welcome">
          <div>
            <span className="admin-dashboard-status">PORTAL READY</span>
            <h2>Your admin workspace is ready.</h2>
            <p>
              Public booking requests are saved here for up to 90 days. Guests
              can then continue to WhatsApp to discuss availability and rates.
            </p>
          </div>
          <a href="/#book" target="_blank" rel="noreferrer">
            View booking page
          </a>
        </section>

        <section className="admin-dashboard-stats" aria-label="Portal status">
          <article className="admin-dashboard-stat">
            <span>BOOKINGS</span>
            <strong>Connected</strong>
            <p>Requests are stored here for up to 90 days.</p>
          </article>
          <article className="admin-dashboard-stat">
            <span>PUBLIC WEBSITE</span>
            <strong>Live</strong>
            <p>Your Lightgate website is available to guests.</p>
          </article>
          <article className="admin-dashboard-stat">
            <span>ADMIN SECURITY</span>
            <strong>Authenticator enabled</strong>
            <p>Sign-in is protected with two-step verification.</p>
          </article>
        </section>

        <div className="admin-dashboard-sections">
          <section
            className="admin-dashboard-panel admin-bookings-panel"
            id="bookings"
          >
            <div className="admin-dashboard-panel-heading">
              <div>
                <p className="admin-dashboard-eyebrow">RESERVATIONS</p>
                <h2>Recent booking requests</h2>
              </div>
              <button
                className="admin-dashboard-button is-quiet"
                type="button"
                onClick={refreshBookings}
                disabled={bookingsLoading || bookingsLoadingMore}
              >
                Refresh
              </button>
            </div>
            {bookingsError && (
              <p className="admin-dashboard-message is-error" role="alert">
                {bookingsError}
              </p>
            )}
            {bookingsLoading ? (
              <p className="admin-bookings-status" role="status">
                Loading booking requests...
              </p>
            ) : bookings.length === 0 ? (
              <div className="admin-bookings-empty">
                <span aria-hidden="true">—</span>
                <h3>No booking requests yet</h3>
                <p>
                  Requests submitted through the website will appear here. They
                  are automatically deleted after 90 days.
                </p>
                <a href="/#book" target="_blank" rel="noreferrer">
                  Open the booking form
                </a>
              </div>
            ) : (
              <>
                <div className="admin-bookings-table-wrap">
                  <table className="admin-bookings-table">
                    <thead>
                      <tr>
                        <th scope="col">Guest</th>
                        <th scope="col">Stay</th>
                        <th scope="col">Guests</th>
                        <th scope="col">Received</th>
                        <th scope="col">Payment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map((booking) => (
                        <tr key={booking.id}>
                          <td>
                            <strong>{booking.guest_name}</strong>
                            <a href={`tel:${booking.guest_phone}`}>
                              {booking.guest_phone}
                            </a>
                            {booking.note && (
                              <span className="admin-booking-note">
                                Note: {booking.note}
                              </span>
                            )}
                          </td>
                          <td>
                            {formatBookingDate(booking.checkin_date)} –{" "}
                            {formatBookingDate(booking.checkout_date)}
                          </td>
                          <td>{booking.guest_count}</td>
                          <td>{formatReceivedDate(booking.created_at)}</td>
                          <td className="admin-booking-payment-cell">
                            {booking.status === "accepted" ? (
                              <>
                                <span className="admin-booking-status is-accepted">
                                  Accepted
                                </span>
                                <a
                                  className="admin-booking-whatsapp-link"
                                  href={getPaymentWhatsAppUrl(booking)}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Open payment message
                                </a>
                              </>
                            ) : (
                              <>
                                <span className="admin-booking-status">
                                  Pending
                                </span>
                                {paymentFormBookingId === booking.id ? (
                                  <form
                                    className="admin-booking-payment-form"
                                    onSubmit={(event) =>
                                      acceptBooking(event, booking)
                                    }
                                  >
                                    <label
                                      htmlFor={`payment-amount-${booking.id}`}
                                    >
                                      Amount (NGN)
                                    </label>
                                    <input
                                      id={`payment-amount-${booking.id}`}
                                      type="number"
                                      min="0.01"
                                      max="999999999.99"
                                      step="0.01"
                                      required
                                      value={paymentAmount}
                                      onChange={(event) =>
                                        setPaymentAmount(event.target.value)
                                      }
                                    />
                                    <label
                                      htmlFor={`payment-instructions-${booking.id}`}
                                    >
                                      Payment details
                                    </label>
                                    <textarea
                                      id={`payment-instructions-${booking.id}`}
                                      rows="3"
                                      maxLength="1000"
                                      required
                                      value={paymentInstructions}
                                      onChange={(event) =>
                                        setPaymentInstructions(
                                          event.target.value,
                                        )
                                      }
                                      placeholder="Enter account name, bank, and account number"
                                    />
                                    {paymentError && (
                                      <span
                                        className="admin-booking-payment-error"
                                        role="alert"
                                      >
                                        {paymentError}
                                      </span>
                                    )}
                                    <button
                                      className="admin-dashboard-button is-primary"
                                      type="submit"
                                      disabled={
                                        acceptingBookingId === booking.id
                                      }
                                    >
                                      {acceptingBookingId === booking.id
                                        ? "Accepting..."
                                        : "Accept & prepare message"}
                                    </button>
                                    <button
                                      className="admin-dashboard-button is-quiet"
                                      type="button"
                                      onClick={() =>
                                        setPaymentFormBookingId("")
                                      }
                                      disabled={
                                        acceptingBookingId === booking.id
                                      }
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <button
                                    className="admin-dashboard-button is-quiet admin-booking-accept"
                                    type="button"
                                    onClick={() => openPaymentForm(booking)}
                                  >
                                    Accept booking
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bookingsHasMore && (
                  <button
                    className="admin-dashboard-button is-quiet admin-bookings-more"
                    type="button"
                    onClick={loadMoreBookings}
                    disabled={bookingsLoadingMore}
                  >
                    {bookingsLoadingMore ? "Loading..." : "Load more"}
                  </button>
                )}
              </>
            )}
          </section>

          <section className="admin-dashboard-panel admin-team-panel" id="team">
            <div className="admin-dashboard-panel-heading">
              <div>
                <p className="admin-dashboard-eyebrow">ACCESS</p>
                <h2>Invite an administrator</h2>
              </div>
            </div>
            <p className="admin-dashboard-panel-copy">
              Admin accounts are invitation-only. Each invitation expires after
              24 hours and requires authenticator setup.
            </p>
            <form className="admin-dashboard-invite" onSubmit={onInvite}>
              <label htmlFor="admin-invite-email">Admin email</label>
              <input
                id="admin-invite-email"
                type="email"
                autoComplete="off"
                required
                value={inviteEmail}
                onChange={(event) => onInviteEmailChange(event.target.value)}
              />
              <button
                className="admin-dashboard-button is-primary"
                type="submit"
                disabled={busy}
              >
                {busy ? "Creating invite..." : "Create invitation"}
              </button>
            </form>
            {inviteUrl && (
              <div className="admin-dashboard-invite-result">
                <label htmlFor="admin-invite-url">
                  Invitation link (expires in 24 hours)
                </label>
                <input
                  id="admin-invite-url"
                  readOnly
                  value={inviteUrl}
                  onFocus={(event) => event.target.select()}
                />
                <button
                  className="admin-dashboard-button is-quiet"
                  type="button"
                  onClick={onCopyInvitation}
                >
                  Copy invitation link
                </button>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default AdminDashboard;

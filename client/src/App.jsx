import { useEffect } from "react";
import { apiRequest } from "./api";
import legacyPage from "./legacy-page.html?raw";
import AdminAuth from "./AdminAuth";
import "./legacy-page.css";

const whatsappNumber = "2348103842476";

async function readApiResponse(response) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok)
    throw new Error(data.error || "The request could not be saved.");
  return data;
}

function HomePage() {
  useEffect(() => {
    const root = document.getElementById("lightgate-page");
    const controller = new AbortController();
    const { signal } = controller;
    const scrollProgress = root.querySelector("#scroll-progress-fill");
    const menuToggle = root.querySelector(".menu-toggle");
    const primaryNav = root.querySelector("#primary-nav");
    const checkin = root.querySelector("#checkin");
    const checkout = root.querySelector("#checkout");
    const availabilityMessage = root.querySelector("#availability-message");
    const bookingForm = root.querySelector("#booking-form");
    const formResult = root.querySelector("#form-result");
    const formSubmit = bookingForm.querySelector(".form-submit");
    const whatsappLink = formResult.querySelector("#whatsapp-continue");
    const today = new Date();
    const todayString = new Date(
      today.getTime() - today.getTimezoneOffset() * 60_000,
    )
      .toISOString()
      .slice(0, 10);

    document.documentElement.classList.add("js");
    root.querySelector("#year").textContent = String(new Date().getFullYear());
    checkin.min = todayString;
    checkout.min = todayString;

    let progressFrame = 0;
    const updateScrollProgress = () => {
      if (progressFrame) return;
      progressFrame = window.requestAnimationFrame(() => {
        const scrollable =
          document.documentElement.scrollHeight - window.innerHeight;
        const progress = scrollable > 0 ? window.scrollY / scrollable : 0;
        scrollProgress.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
        progressFrame = 0;
      });
    };

    window.addEventListener("scroll", updateScrollProgress, {
      passive: true,
      signal,
    });

    menuToggle.addEventListener(
      "click",
      () => {
        const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
        menuToggle.setAttribute("aria-expanded", String(!isExpanded));
        menuToggle.setAttribute(
          "aria-label",
          isExpanded ? "Open navigation" : "Close navigation",
        );
        primaryNav.classList.toggle("is-open", !isExpanded);
      },
      { signal },
    );

    primaryNav.addEventListener(
      "click",
      (event) => {
        if (event.target.closest("a")) {
          menuToggle.setAttribute("aria-expanded", "false");
          menuToggle.setAttribute("aria-label", "Open navigation");
          primaryNav.classList.remove("is-open");
        }
      },
      { signal },
    );

    const updateAvailability = () => {
      checkout.setCustomValidity("");
      if (
        !checkin.value ||
        !checkout.value ||
        checkout.value <= checkin.value
      ) {
        availabilityMessage.textContent =
          "Choose your dates to check availability.";
        availabilityMessage.classList.remove("is-open", "is-closed");
        return;
      }

      availabilityMessage.textContent =
        "Dates are ready to request. Our team will confirm availability and the latest rate on WhatsApp.";
      availabilityMessage.classList.add("is-open");
      availabilityMessage.classList.remove("is-closed");
    };

    checkin.addEventListener(
      "change",
      () => {
        checkout.min = checkin.value || todayString;
        if (checkout.value && checkout.value <= checkin.value)
          checkout.value = "";
        updateAvailability();
      },
      { signal },
    );
    checkout.addEventListener("change", updateAvailability, { signal });

    bookingForm.addEventListener(
      "submit",
      async (event) => {
        event.preventDefault();
        formResult.hidden = true;
        if (!bookingForm.reportValidity()) return;

        if (checkout.value <= checkin.value) {
          checkout.setCustomValidity("Check-out must be after check-in.");
          checkout.reportValidity();
          return;
        }
        checkout.setCustomValidity("");

        const details = Object.fromEntries(new FormData(bookingForm).entries());
        const message = [
          "Hello Lightgate Apartments, I would like to request a booking.",
          `Check-in: ${details.checkin}`,
          `Check-out: ${details.checkout}`,
          `Guests: ${details.guests}`,
          `Name: ${details.name}`,
          `Phone: ${details.phone}`,
          details.note ? `Note: ${details.note}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
        formResult.classList.remove("is-success", "is-error");
        formResult.classList.add("is-pending");
        formResult.querySelector("strong").textContent =
          "Saving your request...";
        formResult.querySelector("span").textContent =
          "Please wait while we save your booking details.";
        whatsappLink.hidden = true;
        formResult.hidden = false;
        formSubmit.disabled = true;
        formSubmit.setAttribute("aria-busy", "true");

        try {
          const response = await apiRequest("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: details.name,
              phone: details.phone,
              checkin: details.checkin,
              checkout: details.checkout,
              guests: Number(details.guests),
              note: details.note,
            }),
          });
          const data = await readApiResponse(response);
          formResult.classList.remove("is-pending");
          formResult.classList.add("is-success");
          formResult.querySelector("strong").textContent = "Request saved.";
          formResult.querySelector("span").textContent =
            `Your request is saved for ${data.retentionDays} days. Continue to WhatsApp to confirm availability.`;
          whatsappLink.textContent = "Continue in WhatsApp";
        } catch (requestError) {
          formResult.classList.remove("is-pending");
          formResult.classList.add("is-error");
          formResult.querySelector("strong").textContent =
            "We could not confirm that your request was saved.";
          formResult.querySelector("span").textContent =
            `${requestError.message} You can still message our team directly; a WhatsApp message will not appear in the admin bookings list unless it was saved here.`;
          whatsappLink.textContent = "Open WhatsApp";
        } finally {
          formSubmit.disabled = false;
          formSubmit.removeAttribute("aria-busy");
          whatsappLink.href = whatsappUrl;
          whatsappLink.hidden = false;
        }
      },
      { signal },
    );

    root.querySelectorAll(".amenities-grid, .gallery-grid").forEach((group) => {
      Array.from(group.children).forEach((item, index) => {
        item.style.setProperty(
          "--reveal-delay",
          `${Math.min(index * 75, 375)}ms`,
        );
      });
    });

    let revealObserver;
    if ("IntersectionObserver" in window) {
      revealObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 },
      );

      root
        .querySelectorAll(".reveal")
        .forEach((item) => revealObserver.observe(item));
    } else {
      root
        .querySelectorAll(".reveal")
        .forEach((item) => item.classList.add("is-visible"));
    }

    return () => {
      controller.abort();
      revealObserver?.disconnect();
      if (progressFrame) window.cancelAnimationFrame(progressFrame);
    };
  }, []);

  return (
    <div id="lightgate-page" dangerouslySetInnerHTML={{ __html: legacyPage }} />
  );
}

function App() {
  return window.location.pathname.startsWith("/admin") ? (
    <AdminAuth />
  ) : (
    <HomePage />
  );
}

export default App;

import React, { useEffect, useState } from "react";
import caliboLogo from "../assets/calibo-logo (2).png";
import "./splash.css";

const BRAND_LETTERS = Array.from("AttendEase");

/**
 * Full-screen intro splash screen displaying the official Calibo AI Academy
 * logo and AttendEase branding before revealing the homepage.
 */
function SplashScreen({ onComplete }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const exitDelay = prefersReduced ? 750 : 2750;
    const doneDelay = prefersReduced ? 1050 : 3400;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, exitDelay);

    const completeTimer = window.setTimeout(() => {
      if (typeof onComplete === "function") {
        onComplete();
      }
    }, doneDelay);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div
      className={`splash-overlay ${exiting ? "is-exiting" : ""}`}
      role="status"
      aria-label="Welcome to AttendEase powered by Calibo AI Academy"
    >
      <div className="splash-ambient" aria-hidden="true">
        <div className="splash-orb splash-orb-1" />
        <div className="splash-orb splash-orb-2" />
        <span className="splash-particle splash-p1" />
        <span className="splash-particle splash-p2" />
        <span className="splash-particle splash-p3" />
        <span className="splash-particle splash-p4" />
        <span className="splash-particle splash-p5" />
        <span className="splash-particle splash-p6" />
      </div>

      <div className="splash-stage">
        <div className="splash-logo-frame">
          <img
            src={caliboLogo}
            alt="Calibo AI Academy Logo"
            className="splash-logo-img"
            decoding="sync"
          />
        </div>

        <div className="splash-text-group">
          <h1 className="splash-title" aria-label="AttendEase">
            {BRAND_LETTERS.map((ch, idx) => (
              <span
                key={`${ch}-${idx}`}
                className="splash-letter"
                style={{ "--char-index": idx }}
                aria-hidden="true"
              >
                {ch}
              </span>
            ))}
          </h1>

          <div className="splash-underline" aria-hidden="true" />

          <p className="splash-tagline">
            Attendance and Leave Tracking System
          </p>

          <p className="splash-powered">Powered by Calibo AI Academy</p>
        </div>
      </div>
    </div>
  );
}

export default SplashScreen;

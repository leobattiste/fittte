import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

/* Every color is a variable with a light and a dark value (app/globals.css). The iPhone app uses the same ones. */
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: token("paper"), // the page
        card: token("card"), // a step lighter: groups and cards
        fill: token("fill"), // a step lighter again: things inside a card, placeholders
        ink: token("ink"), // words, symbols and main buttons
        muted: token("muted"), // second lines, hints
        faint: "var(--faint)", // chevrons
        line: token("line"), // separators between rows
        chip: "var(--chip)", // see-through fill of controls: fields, second buttons, tags
        blue: token("blue"), // on and unread, nothing else
        link: token("link"),
        money: token("money"), // money only
        alert: token("alert"), // likes, unread counts
        danger: token("danger"),
        warn: token("warn"),
      },
      fontFamily: { sans: ["-apple-system", "BlinkMacSystemFont", "SF Pro Text", "system-ui", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"] },
      // Semibold is the strongest weight anywhere.
      fontWeight: { bold: "600", extrabold: "600", black: "600" },
      // Apple's text styles at the default size.
      fontSize: {
        largetitle: ["34px", { lineHeight: "41px", letterSpacing: "0.01em", fontWeight: "600" }],
        title1: ["28px", { lineHeight: "34px" }],
        title2: ["22px", { lineHeight: "28px" }],
        title3: ["20px", { lineHeight: "25px", fontWeight: "600" }],
        headline: ["17px", { lineHeight: "22px", letterSpacing: "-0.02em", fontWeight: "600" }],
        body: ["17px", { lineHeight: "22px", letterSpacing: "-0.02em" }],
        subhead: ["15px", { lineHeight: "20px", letterSpacing: "-0.01em" }],
        footnote: ["13px", { lineHeight: "18px" }],
        caption: ["12px", { lineHeight: "16px" }],
      },
      borderRadius: { card: "var(--r-card)", photo: "16px", bubble: "20px", sheet: "36px" },
      transitionTimingFunction: { ios: "cubic-bezier(.32,.72,0,1)" },
    },
  },
  plugins: [],
} satisfies Config;

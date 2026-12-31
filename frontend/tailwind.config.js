/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          950: "#07130f",
          900: "#0b1913",
          800: "#10231a",
          700: "#193326",
        },
        lime: {
          300: "#d9f99d",
          400: "#c9f56a",
        },
      },
    },
  },
  plugins: [],
};

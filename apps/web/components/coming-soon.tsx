// "COMING SOON", stamped in Al Panino's red, on a store that isn't open
// yet (lib/launch.ts).
export default function ComingSoon({ size = "lg" }: { size?: "lg" | "sm" }) {
  return (
    <p className={`inline-block -rotate-2 rounded-lg border-[3px] border-brand font-display font-extrabold uppercase text-brand ${size === "lg" ? "px-6 py-2.5 text-3xl tracking-[0.14em] sm:text-4xl" : "px-4 py-1.5 text-xl tracking-[0.12em]"}`}>
      Coming soon
    </p>
  );
}

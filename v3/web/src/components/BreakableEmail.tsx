// Wraps an email only after the @ or before a dot: each part is an inline block, which moves to the next line
// whole (not at a hyphen) and only breaks inside when it's wider than the line.
export function BreakableEmail({ email }: { email: string }) {
  return email.split(/(?<=@)|(?=\.)/).map((part, index) => (
    <span key={index} className="inline-block max-w-full">
      {part}
    </span>
  ));
}

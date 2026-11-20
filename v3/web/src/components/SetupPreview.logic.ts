const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export const stamp = (wallClock: string): string =>
  `${wallClock.slice(8, 10)} ${months[Number(wallClock.slice(5, 7)) - 1]} ${wallClock.slice(11, 16)}`;

export const duration = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (hours === 0) {
    return `${rest} min`;
  }

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

// A topic's place in the order, as it reads everywhere: 01, 02, … 24.
export const position = (place: number) => String(place).padStart(2, "0");

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

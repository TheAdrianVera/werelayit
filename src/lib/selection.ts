import type { DetailRecipient } from "@/lib/recipients";

const FIELD_SEP = "\u001f";

export function withSelectionKeys<T extends DetailRecipient>(people: T[]) {
  const seen = new Map<string, number>();
  return people.map((person) => {
    const base = [person.name, person.address, person.phone, person.group].join(
      FIELD_SEP,
    );
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return {
      person,
      key: occurrence === 0 ? base : `${base}${FIELD_SEP}${occurrence}`,
    };
  });
}

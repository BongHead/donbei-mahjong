/** A record as MongoDB stores it: its `id` is the document's `_id`. */
export type Stored<T extends { id: string }> = Omit<T, 'id'> & { _id: string };

export function toDocument<T extends { id: string }>({ id, ...rest }: T): Stored<T> {
    return { _id: id, ...rest };
}

export function fromDocument<T extends { id: string }>({ _id, ...rest }: Stored<T>): T {
    return { id: _id, ...rest } as unknown as T;
}

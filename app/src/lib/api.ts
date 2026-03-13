const API_BASE = import.meta.env.VITE_API_BASE || "";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json();
}

export type Person = {
  id: string;
  treeId?: string;
  name?: string;
  photoUrl?: string;
  details?: {
    notes?: string;
    dates?: string;
    place?: string;
  };
  parentIds?: string[];
  spouseIds?: string[];
  position?: { x: number; y: number } | null;
};

export type Relationship = {
  id: string;
  treeId?: string;
  fromId: string;
  toId: string;
  type: "parent" | "spouse";
};

export function getTree() {
  return request<{ people: Person[]; relationships: Relationship[] }>("/api/tree");
}

export function createPerson(payload: Partial<Person>) {
  return request<Person>("/api/people", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePerson(id: string, payload: Partial<Person>) {
  return request<Person>(`/api/people/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deletePerson(id: string) {
  return request<void>(`/api/people/${id}`, {
    method: "DELETE",
  });
}

export function createRelationship(payload: Partial<Relationship>) {
  return request<Relationship>("/api/relationships", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteRelationship(id: string) {
  return request<void>(`/api/relationships/${id}`, {
    method: "DELETE",
  });
}

export function createPhotoSas(payload: {
  filename?: string;
  contentType?: string;
}) {
  return request<{ uploadUrl: string; blobUrl: string }>("/api/photos/sas", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

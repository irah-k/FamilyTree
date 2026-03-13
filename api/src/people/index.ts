import { randomUUID } from "crypto";
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { getContainers } from "../shared/cosmos";
import { getTreeId } from "../shared/auth";
import { readBody, json } from "../shared/utils";

type PersonDoc = {
  id: string;
  treeId: string;
  name: string;
  photoUrl?: string;
  details?: Record<string, unknown>;
  parentIds?: string[];
  spouseIds?: string[];
  position?: { x: number; y: number } | null;
  createdAt: string;
  updatedAt: string;
};

function removeId(values: string[] = [], id: string) {
  return values.filter((value) => value !== id);
}

async function fetchPerson(
  peopleContainer: ReturnType<typeof getContainers>["people"],
  id: string,
  treeId: string
) {
  const { resource } = await peopleContainer.item(id, treeId).read<PersonDoc>();
  return resource;
}

const httpTrigger: AzureFunction = async function (
  context: Context,
  req: HttpRequest
) {
  const { treeId } = getTreeId(req);
  const { people, relationships } = getContainers();

  try {
    if (req.method === "POST") {
      const body = await readBody<Partial<PersonDoc>>(req);
      const now = new Date().toISOString();
      const person: PersonDoc = {
        id: randomUUID(),
        treeId,
        name: body.name || "Unnamed",
        photoUrl: body.photoUrl || "",
        details: body.details || {},
        parentIds: body.parentIds || [],
        spouseIds: body.spouseIds || [],
        position: body.position || null,
        createdAt: now,
        updatedAt: now,
      };
      await people.items.create(person);
      return json(201, person);
    }

    const personId = req.params.id;
    if (!personId) {
      return json(400, { error: "Person id is required." });
    }

    if (req.method === "PUT") {
      const body = await readBody<Partial<PersonDoc>>(req);
      const existing = await fetchPerson(people, personId, treeId);
      if (!existing) {
        return json(404, { error: "Person not found." });
      }
      const updated: PersonDoc = {
        ...existing,
        name: body.name ?? existing.name,
        details: body.details ?? existing.details,
        photoUrl: body.photoUrl ?? existing.photoUrl,
        position: body.position ?? existing.position,
        updatedAt: new Date().toISOString(),
      };
      await people.items.upsert(updated);
      return json(200, updated);
    }

    if (req.method === "DELETE") {
      const existing = await fetchPerson(people, personId, treeId);
      if (!existing) {
        return json(404, { error: "Person not found." });
      }

      const querySpec = {
        query:
          "SELECT * FROM c WHERE c.treeId = @treeId AND (c.fromId = @id OR c.toId = @id)",
        parameters: [
          { name: "@treeId", value: treeId },
          { name: "@id", value: personId },
        ],
      };
      const { resources: rels } = await relationships.items
        .query(querySpec)
        .fetchAll();

      for (const rel of rels) {
        if (rel.type === "parent" && rel.toId !== personId) {
          const child = await fetchPerson(people, rel.toId, treeId);
          if (child) {
            child.parentIds = removeId(child.parentIds, personId);
            child.updatedAt = new Date().toISOString();
            await people.items.upsert(child);
          }
        }
        if (rel.type === "spouse") {
          const otherId = rel.fromId === personId ? rel.toId : rel.fromId;
          const other = await fetchPerson(people, otherId, treeId);
          if (other) {
            other.spouseIds = removeId(other.spouseIds, personId);
            other.updatedAt = new Date().toISOString();
            await people.items.upsert(other);
          }
        }
        await relationships.item(rel.id, treeId).delete();
      }

      await people.item(personId, treeId).delete();
      return { status: 204 };
    }

    return json(405, { error: "Method not allowed." });
  } catch (error) {
    context.log.error(error);
    return json(500, { error: (error as Error).message });
  }
};

export = httpTrigger;

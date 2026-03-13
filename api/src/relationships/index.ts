import { randomUUID } from "crypto";
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { getContainers } from "../shared/cosmos";
import { getTreeId } from "../shared/auth";
import { readBody, json } from "../shared/utils";

type PersonDoc = {
  id: string;
  treeId: string;
  spouseIds?: string[];
  parentIds?: string[];
  updatedAt?: string;
};

type RelationshipDoc = {
  id: string;
  treeId: string;
  fromId: string;
  toId: string;
  type: "parent" | "spouse";
  createdAt: string;
};

function addUnique(values: string[] = [], value: string) {
  return Array.from(new Set([...values, value]));
}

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
      const body = await readBody<Partial<RelationshipDoc>>(req);
      const type = body.type;
      const fromId = body.fromId;
      const toId = body.toId;

      if (!type || !fromId || !toId) {
        return json(400, { error: "type, fromId, and toId are required." });
      }

      if (fromId === toId) {
        return json(400, { error: "Cannot relate a person to themselves." });
      }

      if (type !== "parent" && type !== "spouse") {
        return json(400, { error: "Invalid relationship type." });
      }

      const [fromPerson, toPerson] = await Promise.all([
        fetchPerson(people, fromId, treeId),
        fetchPerson(people, toId, treeId),
      ]);
      if (!fromPerson || !toPerson) {
        return json(404, { error: "Person not found." });
      }

      let existing: RelationshipDoc | undefined;
      if (type === "spouse") {
        const querySpec = {
          query:
            "SELECT * FROM c WHERE c.treeId = @treeId AND c.type = 'spouse' AND ((c.fromId = @fromId AND c.toId = @toId) OR (c.fromId = @toId AND c.toId = @fromId))",
          parameters: [
            { name: "@treeId", value: treeId },
            { name: "@fromId", value: fromId },
            { name: "@toId", value: toId },
          ],
        };
        const { resources } = await relationships.items
          .query(querySpec)
          .fetchAll();
        existing = resources[0] as RelationshipDoc | undefined;
      } else {
        const querySpec = {
          query:
            "SELECT * FROM c WHERE c.treeId = @treeId AND c.type = 'parent' AND c.fromId = @fromId AND c.toId = @toId",
          parameters: [
            { name: "@treeId", value: treeId },
            { name: "@fromId", value: fromId },
            { name: "@toId", value: toId },
          ],
        };
        const { resources } = await relationships.items
          .query(querySpec)
          .fetchAll();
        existing = resources[0] as RelationshipDoc | undefined;
      }

      if (existing) {
        return json(200, existing);
      }

      const now = new Date().toISOString();
      const rel: RelationshipDoc = {
        id: randomUUID(),
        treeId,
        fromId,
        toId,
        type,
        createdAt: now,
      };

      if (type === "parent") {
        toPerson.parentIds = addUnique(toPerson.parentIds, fromId);
        toPerson.updatedAt = now;
        await people.items.upsert(toPerson);
      }

      if (type === "spouse") {
        fromPerson.spouseIds = addUnique(fromPerson.spouseIds, toId);
        toPerson.spouseIds = addUnique(toPerson.spouseIds, fromId);
        fromPerson.updatedAt = now;
        toPerson.updatedAt = now;
        await Promise.all([
          people.items.upsert(fromPerson),
          people.items.upsert(toPerson),
        ]);
      }

      await relationships.items.create(rel);
      return json(201, rel);
    }

    if (req.method === "DELETE") {
      const relId = req.params.id;
      if (!relId) {
        return json(400, { error: "Relationship id is required." });
      }
      const { resource: rel } =
        await relationships.item(relId, treeId).read<RelationshipDoc>();
      if (!rel) {
        return json(404, { error: "Relationship not found." });
      }

      if (rel.type === "parent") {
        const child = await fetchPerson(people, rel.toId, treeId);
        if (child) {
          child.parentIds = removeId(child.parentIds, rel.fromId);
          child.updatedAt = new Date().toISOString();
          await people.items.upsert(child);
        }
      }

      if (rel.type === "spouse") {
        const [fromPerson, toPerson] = await Promise.all([
          fetchPerson(people, rel.fromId, treeId),
          fetchPerson(people, rel.toId, treeId),
        ]);
        if (fromPerson) {
          fromPerson.spouseIds = removeId(fromPerson.spouseIds, rel.toId);
          fromPerson.updatedAt = new Date().toISOString();
          await people.items.upsert(fromPerson);
        }
        if (toPerson) {
          toPerson.spouseIds = removeId(toPerson.spouseIds, rel.fromId);
          toPerson.updatedAt = new Date().toISOString();
          await people.items.upsert(toPerson);
        }
      }

      await relationships.item(relId, treeId).delete();
      return { status: 204 };
    }

    return json(405, { error: "Method not allowed." });
  } catch (error) {
    context.log.error(error);
    return json(500, { error: (error as Error).message });
  }
};

export = httpTrigger;

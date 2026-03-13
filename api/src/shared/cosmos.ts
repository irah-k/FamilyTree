import { CosmosClient, Container } from "@azure/cosmos";

let client: CosmosClient | undefined;

function getClient() {
  if (client) return client;
  const connectionString = process.env.COSMOS_CONNECTION;
  if (connectionString) {
    client = new CosmosClient(connectionString);
    return client;
  }
  const endpoint = process.env.COSMOS_ENDPOINT;
  const key = process.env.COSMOS_KEY;
  if (!endpoint || !key) {
    throw new Error("Cosmos DB connection is not configured.");
  }
  client = new CosmosClient({ endpoint, key });
  return client;
}

export function getContainers(): {
  people: Container;
  relationships: Container;
} {
  const dbName = process.env.COSMOS_DB_NAME || "familytree";
  const peopleContainerName =
    process.env.COSMOS_PEOPLE_CONTAINER || "people";
  const relationshipsContainerName =
    process.env.COSMOS_RELATIONSHIPS_CONTAINER || "relationships";
  const db = getClient().database(dbName);
  return {
    people: db.container(peopleContainerName),
    relationships: db.container(relationshipsContainerName),
  };
}

export async function queryByTree<T>(
  container: Container,
  treeId: string
): Promise<T[]> {
  const querySpec = {
    query: "SELECT * FROM c WHERE c.treeId = @treeId",
    parameters: [{ name: "@treeId", value: treeId }],
  };
  const { resources } = await container.items.query(querySpec).fetchAll();
  return resources as T[];
}

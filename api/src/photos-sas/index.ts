import { randomUUID } from "crypto";
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import {
  BlobSASPermissions,
  BlobServiceClient,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { getTreeId } from "../shared/auth";
import { readBody, json } from "../shared/utils";

type SasBody = {
  filename?: string;
  contentType?: string;
};

function parseConnectionString(connectionString: string) {
  const pairs = connectionString.split(";").map((part) => part.trim());
  const map: Record<string, string> = {};
  for (const pair of pairs) {
    const [key, ...rest] = pair.split("=");
    if (!key) continue;
    map[key] = rest.join("=");
  }
  return map;
}

function getCredential(connectionString: string) {
  const config = parseConnectionString(connectionString);
  if (!config.AccountName || !config.AccountKey) {
    throw new Error("Storage connection string is missing account details.");
  }
  return new StorageSharedKeyCredential(config.AccountName, config.AccountKey);
}

const httpTrigger: AzureFunction = async function (
  context: Context,
  req: HttpRequest
) {
  try {
    const connectionString = process.env.BLOB_CONNECTION;
    if (!connectionString) {
      return json(500, { error: "Blob storage is not configured." });
    }

    const { userId } = getTreeId(req);
    const body = await readBody<SasBody>(req);
    const rawName = body.filename || "photo";
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const blobName = `${userId}/${randomUUID()}-${safeName}`;
    const containerName = process.env.BLOB_CONTAINER || "photos";

    const blobService = BlobServiceClient.fromConnectionString(
      connectionString
    );
    const containerClient = blobService.getContainerClient(containerName);
    await containerClient.createIfNotExists();
    const blobClient = containerClient.getBlockBlobClient(blobName);

    const credential = getCredential(connectionString);
    const expiresOn = new Date(Date.now() + 15 * 60 * 1000);
    const sas = generateBlobSASQueryParameters(
      {
        containerName,
        blobName,
        permissions: BlobSASPermissions.parse("cw"),
        expiresOn,
      },
      credential
    ).toString();

    return json(200, {
      uploadUrl: `${blobClient.url}?${sas}`,
      blobUrl: blobClient.url,
    });
  } catch (error) {
    context.log.error(error);
    return json(500, { error: (error as Error).message });
  }
};

export = httpTrigger;

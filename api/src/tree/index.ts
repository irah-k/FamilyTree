import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { getContainers, queryByTree } from "../shared/cosmos";
import { getTreeId } from "../shared/auth";
import { json } from "../shared/utils";

type Person = Record<string, unknown>;
type Relationship = Record<string, unknown>;

const httpTrigger: AzureFunction = async function (
  context: Context,
  req: HttpRequest
) {
  try {
    const { treeId } = getTreeId(req);
    const { people, relationships } = getContainers();
    const [peopleItems, relationshipItems] = await Promise.all([
      queryByTree<Person>(people, treeId),
      queryByTree<Relationship>(relationships, treeId),
    ]);
    return json(200, { people: peopleItems, relationships: relationshipItems });
  } catch (error) {
    context.log.error(error);
    return json(500, { error: (error as Error).message });
  }
};

export = httpTrigger;

import React, {
  useEffect,
  useState,
  useDeferredValue,
  startTransition,
} from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  Node,
  Edge,
} from "reactflow";
import dagre from "dagre";
import Fuse from "fuse.js";
import PersonNode, { PersonNodeData } from "./components/PersonNode";
import {
  createPerson,
  createPhotoSas,
  createRelationship,
  deletePerson,
  deleteRelationship,
  getTree,
  updatePerson,
  Person,
  Relationship,
} from "./lib/api";

const nodeTypes = { person: PersonNode };

function buildLayout(nodes: Node<PersonNodeData>[], edges: Edge[]) {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: "TB", nodesep: 50, ranksep: 90 });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: 180, height: 70 });
  });

  edges
    .filter((edge) => edge.data?.type === "parent")
    .forEach((edge) => {
      dagreGraph.setEdge(edge.source, edge.target);
    });

  dagre.layout(dagreGraph);

  return nodes.map((node) => {
    if (node.data?.hasStoredPosition) {
      return node;
    }
    const layout = dagreGraph.node(node.id);
    if (!layout) {
      return node;
    }
    return {
      ...node,
      position: { x: layout.x - 90, y: layout.y - 35 },
    };
  });
}

function buildGraph(
  people: Person[],
  relationships: Relationship[],
  selectedId: string | null
) {
  const nodes = people.map((person) => ({
    id: person.id,
    type: "person",
    position: person.position || { x: 0, y: 0 },
    data: {
      name: person.name,
      subtitle: person.details?.notes || person.details?.place || "",
      photoUrl: person.photoUrl,
      selected: person.id === selectedId,
      hasStoredPosition: Boolean(person.position),
    },
  }));

  const edges = relationships.map((rel) => {
    const isParent = rel.type === "parent";
    return {
      id: rel.id,
      source: rel.fromId,
      target: rel.toId,
      type: isParent ? "smoothstep" : "straight",
      markerEnd: isParent ? { type: MarkerType.ArrowClosed } : undefined,
      style: {
        stroke: isParent ? "#0c6f6a" : "#d57a3a",
        strokeWidth: isParent ? 2 : 2,
      },
      data: { type: rel.type },
    };
  });

  const needsLayout = nodes.every((node) => !node.data.hasStoredPosition);
  return {
    nodes: needsLayout ? buildLayout(nodes, edges) : nodes,
    edges,
  };
}

function FamilyTree() {
  const [people, setPeople] = useState<Person[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonNodeData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Person | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<Person[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [hasFit, setHasFit] = useState(false);
  const [parentCandidate, setParentCandidate] = useState("");
  const [spouseCandidate, setSpouseCandidate] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);
  const { getNode, setCenter, fitView } = useReactFlow();

  useEffect(() => {
    let active = true;
    setLoading(true);
    getTree()
      .then((data) => {
        if (!active) return;
        setPeople(data.people || []);
        setRelationships(data.relationships || []);
      })
      .catch((error) => {
        if (!active) return;
        setStatus(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const graph = buildGraph(people, relationships, selectedId);
    startTransition(() => {
      setNodes(graph.nodes);
      setEdges(graph.edges);
    });
  }, [people, relationships, selectedId, setEdges, setNodes]);

  useEffect(() => {
    if (!nodes.length || hasFit) return;
    fitView({ padding: 0.2, duration: 400 });
    setHasFit(true);
  }, [nodes, fitView, hasFit]);

  useEffect(() => {
    const selected = people.find((person) => person.id === selectedId);
    setDraft(selected ? { ...selected } : null);
  }, [people, selectedId]);

  useEffect(() => {
    if (!deferredQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    const fuse = new Fuse(people, {
      keys: ["name", "details.notes", "details.place"],
      threshold: 0.35,
    });
    setSearchMatches(
      fuse.search(deferredQuery).slice(0, 6).map((match) => match.item)
    );
  }, [deferredQuery, people]);

  function focusPerson(personId) {
    setSelectedId(personId);
    const node = getNode(personId);
    if (node) {
      setCenter(node.position.x + 80, node.position.y + 40, {
        zoom: 1.2,
        duration: 400,
      });
    }
  }

  async function handleAddPerson() {
    setStatus("");
    try {
      const created = await createPerson({
        name: "New person",
        details: { notes: "" },
      });
      setPeople((prev) => [...prev, created]);
      setSelectedId(created.id);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function handleSaveDraft() {
    if (!draft) return;
    setStatus("");
    try {
      const updated = await updatePerson(draft.id, {
        name: draft.name,
        details: draft.details,
        photoUrl: draft.photoUrl,
        position: draft.position,
      });
      setPeople((prev) =>
        prev.map((person) => (person.id === updated.id ? updated : person))
      );
      setStatus("Saved");
      setTimeout(() => setStatus(""), 1200);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function handleDeletePerson() {
    if (!draft) return;
    if (!confirm("Delete this person and their relationships?")) return;
    setStatus("");
    try {
      await deletePerson(draft.id);
      setPeople((prev) => prev.filter((person) => person.id !== draft.id));
      setRelationships((prev) =>
        prev.filter(
          (rel) => rel.fromId !== draft.id && rel.toId !== draft.id
        )
      );
      setSelectedId(null);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function handlePhotoUpload(file) {
    if (!file || !draft) return;
    setUploading(true);
    setStatus("");
    try {
      const { uploadUrl, blobUrl } = await createPhotoSas({
        filename: file.name,
        contentType: file.type,
      });
      await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "x-ms-blob-type": "BlockBlob",
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      const updated = await updatePerson(draft.id, { photoUrl: blobUrl });
      setPeople((prev) =>
        prev.map((person) => (person.id === updated.id ? updated : person))
      );
      setDraft((prev) => (prev ? { ...prev, photoUrl: blobUrl } : prev));
    } catch (error) {
      setStatus(error.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleAddRelationship(type, otherId) {
    if (!draft || !otherId) return;
    setStatus("");
    try {
      const payload =
        type === "parent"
          ? { type, fromId: otherId, toId: draft.id }
          : { type, fromId: draft.id, toId: otherId };
      const created = await createRelationship(payload);
      setRelationships((prev) =>
        prev.some((rel) => rel.id === created.id) ? prev : [...prev, created]
      );
      setParentCandidate("");
      setSpouseCandidate("");
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function handleRemoveRelationship(relId) {
    setStatus("");
    try {
      await deleteRelationship(relId);
      setRelationships((prev) => prev.filter((rel) => rel.id !== relId));
    } catch (error) {
      setStatus(error.message);
    }
  }

  const selectedPerson = draft;
  const parentRels = relationships.filter(
    (rel) => rel.type === "parent" && rel.toId === selectedId
  );
  const spouseRels = relationships.filter(
    (rel) =>
      rel.type === "spouse" &&
      (rel.fromId === selectedId || rel.toId === selectedId)
  );

  const availableParents = people.filter(
    (person) =>
      person.id !== selectedId &&
      !parentRels.some((rel) => rel.fromId === person.id)
  );
  const availableSpouses = people.filter(
    (person) =>
      person.id !== selectedId &&
      !spouseRels.some(
        (rel) => rel.fromId === person.id || rel.toId === person.id
      )
  );

  return (
    <div className="app-shell">
      <header>
        <div className="brand">
          <div className="muted">Family</div>
          <h1>Tree Studio</h1>
        </div>
        <div className="toolbar">
          <div className="search">
            <input
              placeholder="Search people..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && searchMatches[0]) {
                  focusPerson(searchMatches[0].id);
                  setSearchQuery("");
                }
              }}
            />
          </div>
          <button className="button" onClick={handleAddPerson}>
            Add person
          </button>
        </div>
      </header>

      <div className="canvas">
        {loading ? (
          <div className="empty">Loading your family tree...</div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => focusPerson(node.id)}
            onNodeDragStop={(_, node) => {
              setPeople((prev) =>
                prev.map((person) =>
                  person.id === node.id
                    ? { ...person, position: node.position }
                    : person
                )
              );
              updatePerson(node.id, { position: node.position }).catch(() => {
                setStatus("Failed to save node position.");
              });
            }}
            fitView
            minZoom={0.3}
          >
            <Background color="#e6ddd3" gap={20} />
            <MiniMap
              nodeColor="#0c6f6a"
              maskColor="rgba(248, 243, 234, 0.7)"
            />
            <Controls />
          </ReactFlow>
        )}
      </div>

      <aside className="drawer">
        <h2>{selectedPerson ? "Edit person" : "Select a person"}</h2>
        {status && <div className="muted">{status}</div>}
        {!selectedPerson ? (
          <div className="empty">
            Tap a node to edit details or create relationships.
          </div>
        ) : (
          <>
            <div>
              <label>Name</label>
              <input
                value={selectedPerson.name || ""}
                onChange={(event) =>
                  setDraft((prev) =>
                    prev ? { ...prev, name: event.target.value } : prev
                  )
                }
              />
            </div>
            <div>
              <label>Notes</label>
              <textarea
                value={selectedPerson.details?.notes || ""}
                onChange={(event) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          details: {
                            ...(prev.details || {}),
                            notes: event.target.value,
                          },
                        }
                      : prev
                  )
                }
              />
            </div>
            <div>
              <label>Important dates</label>
              <input
                placeholder="Example: born 1952, married 1975"
                value={selectedPerson.details?.dates || ""}
                onChange={(event) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          details: {
                            ...(prev.details || {}),
                            dates: event.target.value,
                          },
                        }
                      : prev
                  )
                }
              />
            </div>
            <div>
              <label>Places</label>
              <input
                placeholder="Example: Chennai, San Jose"
                value={selectedPerson.details?.place || ""}
                onChange={(event) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          details: {
                            ...(prev.details || {}),
                            place: event.target.value,
                          },
                        }
                      : prev
                  )
                }
              />
            </div>
            <div>
              <label>Photo</label>
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={(event) =>
                  handlePhotoUpload(event.target.files?.[0])
                }
              />
            </div>
            <button className="button" onClick={handleSaveDraft}>
              Save changes
            </button>
            <button className="button secondary" onClick={handleDeletePerson}>
              Delete person
            </button>

            <div>
              <label>Parents</label>
              <div className="list">
                {parentRels.length === 0 && (
                  <div className="muted">No parents linked yet.</div>
                )}
                {parentRels.map((rel) => {
                  const parent = people.find((p) => p.id === rel.fromId);
                  return (
                    <div className="pill" key={rel.id}>
                      <span>{parent?.name || "Unknown"}</span>
                      <button onClick={() => handleRemoveRelationship(rel.id)}>
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
              <select
                value={parentCandidate}
                onChange={(event) => setParentCandidate(event.target.value)}
              >
                <option value="">Add parent...</option>
                {availableParents.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
              <button
                className="button secondary"
                onClick={() => handleAddRelationship("parent", parentCandidate)}
                disabled={!parentCandidate}
              >
                Link parent
              </button>
            </div>

            <div>
              <label>Spouses</label>
              <div className="list">
                {spouseRels.length === 0 && (
                  <div className="muted">No spouses linked yet.</div>
                )}
                {spouseRels.map((rel) => {
                  const spouseId =
                    rel.fromId === selectedId ? rel.toId : rel.fromId;
                  const spouse = people.find((p) => p.id === spouseId);
                  return (
                    <div className="pill" key={rel.id}>
                      <span>{spouse?.name || "Unknown"}</span>
                      <button onClick={() => handleRemoveRelationship(rel.id)}>
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
              <select
                value={spouseCandidate}
                onChange={(event) => setSpouseCandidate(event.target.value)}
              >
                <option value="">Add spouse...</option>
                {availableSpouses.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
              <button
                className="button secondary"
                onClick={() => handleAddRelationship("spouse", spouseCandidate)}
                disabled={!spouseCandidate}
              >
                Link spouse
              </button>
            </div>
          </>
        )}
      </aside>

      {searchMatches.length > 0 && (
        <div className="drawer" style={{ gridColumn: "1 / -1" }}>
          <div className="muted">Quick matches</div>
          <div className="list">
            {searchMatches.map((person) => (
              <div className="pill" key={person.id}>
                <span>{person.name}</span>
                <button
                  onClick={() => {
                    focusPerson(person.id);
                    setSearchQuery("");
                  }}
                >
                  Focus
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FamilyTree />
    </ReactFlowProvider>
  );
}

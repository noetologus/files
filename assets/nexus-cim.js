/* U3VE Nexus → CIM JSON-LD (v32.5 §1.4).
 *
 * Dutch network operators work in IEC 61970/61968 (CIM). The exporter maps the
 * typed Nexus model onto the handful of CIM classes that cover a network sketch:
 * ConnectivityNode (a bus), EnergyConsumer (a load), GeneratingUnit (a source),
 * PowerTransformer (a converter), ACLineSegment (a line/interconnector). It
 * never invents a class the ontology does not justify: unknown types become an
 * EquipmentContainer note rather than a guessed class.
 *
 * Pure: no DOM, no clock, no network. Output is a JSON-LD document (2 context
 * entries + @graph). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.cim-jsonld/1.0";
  var CTX = {
    cim: "http://iec.ch/TC57/2013/CIM-schema-cim16#",
    rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    xsd: "http://www.w3.org/2001/XMLSchema#",
    mrid: "cim:IdentifiedObject.mRID",
    name: "cim:IdentifiedObject.name",
    label: "http://www.w3.org/2000/01/rdf-schema#label"
  };
  /* Nexus ontology type -> CIM class. Bus-like -> ConnectivityNode; generation
     and storage -> GeneratingUnit; load -> EnergyConsumer; converter -> Power-
     Transformer; line/interconnector -> ACLineSegment. */
  var CLASS = {
    Bus: "cim:ConnectivityNode", HeatBus: "cim:ConnectivityNode", FuelBus: "cim:ConnectivityNode",
    Wind: "cim:GeneratingUnit", Solar: "cim:GeneratingUnit", Gas: "cim:GeneratingUnit",
    GasSource: "cim:GeneratingUnit", Battery: "cim:GeneratingUnit",
    Load: "cim:EnergyConsumer", HeatLoad: "cim:EnergyConsumer",
    HeatPump: "cim:PowerTransformer",
    Line: "cim:ACLineSegment", Interconnector: "cim:ACLineSegment"
  };

  function mrid(prefix, id) { return "urn:u3ve:" + prefix + ":" + String(id).replace(/[^A-Za-z0-9_.-]/g, "_"); }

  function build(model, opts) {
    opts = opts || {};
    var doc = {
      "@context": CTX,
      "@id": "urn:u3ve:model:" + String((opts.projectId || (model && model.id) || "model")),
      "@type": "cim:Scalar",
      schema: SCHEMA,
      name: (opts.title || (model && model.title) || "U3VE Nexus model"),
      "@graph": []
    };
    var nodes = {};
    (model && model.components || []).forEach(function (c) {
      var cls = CLASS[c.type] || "cim:EquipmentContainer";
      var node = {
        "@id": "urn:u3ve:component:" + c.id,
        "@type": cls,
        mrid: mrid(cls.split(":")[1], c.id),
        name: c.label || c.id,
        nexusType: c.type,
        nexusId: c.id,
        label: c.label || c.id
      };
      var params = c.params || {};
      Object.keys(params).forEach(function (k) {
        if (typeof params[k] === "number") node["cim:" + k] = { "@value": params[k], "@type": "xsd:double" };
      });
      doc["@graph"].push(node);
      nodes[c.id] = node;
    });
    (model && model.connections || []).forEach(function (conn) {
      if (!conn || !conn.from || !conn.to) return;
      // the CIM link is a Terminal pair: one AC line terminal back onto the bus side
      doc["@graph"].push({
        "@id": "urn:u3ve:terminal:" + conn.id,
        "@type": "cim:Terminal",
        mrid: mrid("Terminal", conn.id),
        name: conn.id,
        nexusFrom: conn.from.component + "." + conn.from.port,
        nexusTo: conn.to.component + "." + conn.to.port,
        ConductingEquipment: "urn:u3ve:component:" + conn.from.component,
        ConnectivityNode: "urn:u3ve:component:" + conn.to.component,
        domain: conn.domain || null,
        kind: conn.kind || "flow"
      });
    });
    return doc;
  }

  function toText(model, opts) { return JSON.stringify(build(model, opts), null, 2); }

  U.NexusCim = { SCHEMA: SCHEMA, CLASS: CLASS, build: build, toText: toText };
})(typeof window !== "undefined" ? window : globalThis);

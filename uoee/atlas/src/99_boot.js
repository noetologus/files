/* UOEE Atlas v2.0 — запуск: регистрация экранов, образец импорта, старт. */
import { App } from "./90_shell.js";
import { SCREENS } from "./85_screens.js";
import { searchIndex, buildIndex } from "./75_search.js";
import { nodesInPolygon, nodesInFrame } from "./40_layout.js";
import { validate } from "./60_validate.js";
import { DICT } from "./80_i18n.js";
import { knowSearch, knowRows, knowStats, quizAnswerIsRight } from "./86_knowledge.js";

App.prototype.SCREENS = SCREENS;

const SAMPLE_IMPORT = `@prefix ex: <http://example.org/logistics#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .

ex:Заказ a owl:Class ; rdfs:label "Заказ"@ru , "Order"@en ;
  rdfs:comment "Поручение на поставку товара клиенту."@ru .
ex:Отгрузка a owl:Class ; rdfs:label "Отгрузка"@ru ; rdfs:subClassOf ex:Заказ .
ex:Клиент a owl:Class ; rdfs:label "Клиент"@ru .
ex:Склад a owl:Class ; rdfs:label "Склад"@ru .
ex:Клиент owl:disjointWith ex:Склад .
ex:содержит a owl:ObjectProperty ; rdfs:label "содержит"@ru ;
  rdfs:domain ex:Заказ ; rdfs:range ex:Склад .
ex:оформленКлиентом a owl:ObjectProperty ; rdfs:label "оформлен клиентом"@ru ;
  rdfs:domain ex:Заказ ; rdfs:range ex:Клиент .
ex:Заказ-1001 a owl:NamedIndividual ; rdfs:label "Заказ № 1001"@ru .
`;

function boot() {
  window.__SAMPLE__ = SAMPLE_IMPORT;
  window.__searchIndex = searchIndex;
  window.__buildIndex = buildIndex;
  window.__validate = validate;
  window.__i18n = DICT;
  window.__nodesInPolygon = nodesInPolygon;
  window.__nodesInFrame = nodesInFrame;
  window.__know = { knowSearch, knowRows, knowStats, quizAnswerIsRight };
  const app = new App(document);
  window.__atlasBootError = null;
  app.boot().then((instance) => {
    window.__atlasReady = true;
    window.__atlas = instance;
  }).catch((error) => {
    window.__atlasBootError = String(error && error.stack ? error.stack : error);
    const status = document.getElementById("status");
    if (status) status.textContent = `boot error: ${error}`;
    console.error("boot error", error);
  });
}

if (typeof document !== "undefined" && document.readyState !== "loading") boot();
else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", boot);

# Corpus relabelling, v28.2

A label changes only when the corpus contradicts itself or physics, never to
match the extractor. Every change is listed with the reason and the document.

| document | text | was | now | reason |
|---|---|---|---|---|
| G-177 | Температура падает на 3 °C в час. | temperature | rate | The corpus already labels the identical construction "Давление растёт на 0.2 бар в минуту" as rate. A change per unit time is a rate in both cases; two labels for one construction make the accuracy metric measure naming. |

Nothing else is relabelled. The remaining disagreements are extractor defects and
stay in the report as defects.

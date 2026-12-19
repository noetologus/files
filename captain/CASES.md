# CASES — worked examples

These are calibration examples, not claims about real assets. The numbers are
illustrative. The point is the **shape of the reasoning** and the honesty of the
ladder.

---

## Case 1 — Energy node (gas plant + grid)

### Frame

**Decision question:** Should the operator invest in storage, demand response,
or a new gas unit to meet peak load under a renewable-capacity target?

**Boundary:** one grid node, one year, hourly resolution; fuel price exogenous;
weather exogenous; neighboring nodes as fixed interchange.

**Success test:** a model that predicts peak-hour price and unserved energy
within a stated error, and ranks the three options with uncertainty.

### Collect

Sources: grid connection agreement (B), SCADA load series (A), fuel contract
(B), control-room interview (C), maintenance log (B), weather series (A).

Negative evidence: no measured storage round-trip efficiency; no outage history
for the new unit.

### Lexicon

Terms: plant, grid, gas, electricity, heat, emission, price, cost, load,
capacity, operator, constraint, goal. Relations: plant supplies grid; plant
consumes gas; plant produces emission; price increases cost; operator limits
load; capacity reduces consumption; goal targets reliability.

### Ontology

- Asset: plant, grid.
- Flow: gas, electricity, heat, emission, cost.
- Stock: capacity.
- Quantity: price, load.
- Agent: operator.
- Goal: reliability.
- Constraint: emission limit.

Units: electricity MWh, power MW, price EUR/MWh, cost EUR, emission t, time h.

### Causal

Positive: price → cost; gas → emission; capacity → reliability.
Negative: capacity → consumption; emission constraint → dispatch.
Loops: price → cost → dispatch → demand → price (balancing, if demand responds).

### Equations (candidates)

```
demand = base + a*sin(2*pi*(t-8)/24) + b*exp(-((t-19)^2)/7)
solar = solarCap*max(0, sin(pi*(t-6)/12))*(1-cloud)
wind = windCap*(0.55 + 0.45*sin(t/3.2 + phase))
gas = max(0, demand - solar - wind)
price = basePrice + 28*max(0, demand - solar - wind) + 6*sin(t/2.1)
emission = gas*0.42
cost = gas* fuelPrice + storageCost
constraint emission <= cap
```

Kernel: square if fuel price, capacities and coefficients are measured; otherwise
underdetermined. Ladder: 4 until SCADA data binds the coefficients; 5 after
out-of-sample validation.

### Decision

Options: storage, demand response, new gas unit, hybrid. Criteria: cost, CO2,
reliability, lead time, reversibility. The first experiment: a 6-week demand
response pilot on one feeder, measuring peak reduction and rebound; kill if
peak reduction < 5% or rebound > 40%.

---

## Case 2 — Company (service business)

### Frame

**Decision question:** Which growth lever should the company fund next quarter:
sales capacity, retention, or automation?

**Boundary:** one business unit, four quarters; market demand exogenous; brand
reputation slow-moving.

### Lexicon / ontology

Actors: customers, sales team, service team, suppliers. Assets: CRM, service
platform. Flows: revenue, cost, churn, leads. Stocks: customer base, backlog.
Goals: profit, retention. Constraints: budget, headcount.

### Causal

- Sales capacity → leads → new customers → revenue.
- Service quality → retention → revenue.
- Automation → cost reduction and service quality (two paths, one positive, one
  possibly negative if quality drops).
- Backlog → waiting time → churn (balancing loop).

### Equations

```
revenue = customers * ARPU
customers[t+1] = customers[t] + new - churned
churned = customers * churn_rate
churn_rate = f(waiting_time, quality)
waiting_time = backlog / service_capacity
profit = revenue - fixed_cost - variable_cost
constraint headcount <= budget / salary
```

Kernel: underdetermined without churn/ARPU data. The decision is not to build a
full twin; it is to instrument churn by cohort and waiting time.

### Decision

The highest-leverage move is usually retention, not sales, if churn is high; but
the model must show the elasticity. First experiment: cohort-level churn
instrumentation for 8 weeks; kill the retention hypothesis if churn is flat
across waiting-time buckets.

---

## Case 3 — Public policy (congestion + emissions)

### Frame

**Decision question:** Which policy package reduces congestion and emissions
without regressive access effects?

**Boundary:** one metropolitan area, five years; regional economy exogenous;
land use slow.

### Ontology

Agents: commuters, freight, transit authority, city. Assets: roads, transit.
Flows: trips, emissions, revenue. Stocks: vehicle fleet, housing. Goals:
accessibility, emissions, equity. Constraints: budget, legal, political.

### Causal

- Road capacity → travel time (negative) but → induced demand (positive loop).
- Transit frequency → ridership → revenue → frequency (reinforcing).
- Congestion charge → demand (negative) and revenue (positive), with equity
  effects.
- Emissions ← vehicle-km × emission factor.

### Equations

```
travel_time = free_flow * (1 + a*(volume/capacity)^b)   # BPR
volume = induced_demand(capacity, price, transit)
emissions = vehicle_km * emission_factor
revenue = charge * charged_trips
constraint budget: cost <= budget
objective: min emissions + lambda*travel_time - mu*access
```

Kernel: overdetermined if both BPR and induced-demand equations are fitted to
the same data; choose one. Twin: requires travel surveys, traffic counts, transit
ridership, emissions factors.

### Decision

The robust package is usually a combination: transit frequency + targeted
pricing + freight windows. The first experiment: a 12-week cordon pilot with
exemptions; kill if access loss for low-income trips exceeds threshold or
emissions reduction is < 3%.

---

## What the cases teach

1. The **decision question** determines the boundary, not the data.
2. The **ontology** is small and typed; the rest is noise.
3. The **causal graph** is where the insight lives; equations are bookkeeping
   until the causal structure is right.
4. The **kernel** is the honesty layer: it says whether the data can identify
   the model.
5. The **decision** is not the model; it is a choice under uncertainty with a
   kill criterion.

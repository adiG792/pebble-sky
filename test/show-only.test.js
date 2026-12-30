const test = require("node:test");
const assert = require("node:assert/strict");
const { showing, onlyShows, refusal } = require("../app/show-only");
const { tool } = require("../app/commands");
const { setOption } = require("../app/options");
const { reviewLevel } = require("../app/providers");

test("only marks and waiting pass, whatever else the AI asks for", async () => {
  const ran = [];
  let on = true;
  const act = showing(
    () => on,
    async (steps, ...more) => void ran.push([steps, ...more]),
  );
  const { enum: actions } =
    tool.parameters.properties.steps.items.properties.action;
  const passed = actions.filter((action) => onlyShows([{ action }]));
  assert.deepEqual(passed, ["label", "box", "line", "wait"]);
  // One step that isn't allowed holds back all of them.
  const mixed = [{ action: "box" }, { action: "click" }];
  assert.equal(await act(mixed), refusal);
  assert.equal(await act([{ action: "click_control", ref: "c1" }]), refusal);
  assert.deepEqual(ran, []);
  await act([{ action: "box" }], false, "check");
  assert.deepEqual(ran, [[[{ action: "box" }], false, "check"]]);
  on = false;
  await act(mixed);
  assert.equal(ran.length, 2);
});

test("it's a choice like the others in Ask before", () => {
  const config = setOption({}, "reviewMode", "show");
  assert.equal(reviewLevel(config), "show");
  assert.equal(setOption({}, "longest", 40).longest, 40);
  assert.equal(setOption({}, "checkResult", "always").checkResult, "always");
  for (const [name, value] of [
    ["longest", 400],
    ["longest", "20"],
    ["checkResult", "sometimes"],
    ["keepRecord", "yes"],
  ])
    assert.throws(() => setOption({}, name, value), name);
});

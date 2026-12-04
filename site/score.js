(function () {
  var figure = document.querySelector(".score");
  if (!figure) return;
  var svg = figure.querySelector("svg");
  var plans = { hard: [1, 2, 4, 7, 12, 20], good: [1, 3, 8, 19, 45, 100], easy: [2, 8, 27, 80, 220, 540] };
  var pitches = [90, 75, 60, 75, 45, 60];
  var NS = "http://www.w3.org/2000/svg";
  var width = 0;
  function add(parent, name, attrs, text) {
    var el = document.createElementNS(NS, name);
    for (var key in attrs) el.setAttribute(key, attrs[key]);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function draw() {
    var days = plans[figure.querySelector("input:checked").value];
    width = figure.clientWidth;
    if (width < 640) days = days.slice(0, 4);
    svg.setAttribute("viewBox", "0 0 " + width + " 190");
    svg.textContent = "";
    for (var i = 0; i < 5; i++) add(svg, "line", { class: "staff", x1: 0, x2: width, y1: 45 + i * 15, y2: 45 + i * 15 });
    [[0, 8], [12, 2], [width - 14, 2], [width - 8, 8]].forEach(function (bar) {
      add(svg, "rect", { class: "bar", x: bar[0], y: 45, width: bar[1], height: 60 });
    });
    [[22, 67.5], [22, 82.5], [width - 24, 67.5], [width - 24, 82.5]].forEach(function (dot) {
      add(svg, "circle", { class: "bar", cx: dot[0], cy: dot[1], r: 3.5 });
    });
    var last = Math.sqrt(days[days.length - 1]);
    var xs = days.map(function (day, index) {
      var pad = width < 640 ? 45 : 70;
      return pad + (index * 0.35 / (days.length - 1) + 0.65 * (Math.sqrt(day) - 1) / (last - 1)) * (width - pad * 2 - 10);
    });
    days.forEach(function (day, index) {
      var x = xs[index];
      var y = pitches[index];
      var note = add(svg, "g", { class: "note", style: "--i:" + index });
      add(note, "ellipse", { class: "head", cx: x, cy: y, rx: 10, ry: 7.5, transform: "rotate(-20 " + x + " " + y + ")" });
      add(note, "line", { class: "stem", x1: x + 9, x2: x + 9, y1: y - 2, y2: y - 42 });
      add(svg, "text", { class: "day", x: x, y: 145 }, "day " + day);
      if (index) {
        var from = xs[index - 1];
        add(svg, "path", { class: "slur", d: "M" + from + " 156 Q" + (from + x) / 2 + " 176 " + x + " 156" });
        add(svg, "text", { class: "gap", x: (from + x) / 2, y: 186 }, "+" + (day - days[index - 1]));
      }
    });
    svg.setAttribute("aria-label", "Reviews on days " + days.join(", ") + ": the gap between them keeps widening.");
  }
  figure.addEventListener("change", draw);
  window.addEventListener("resize", function () {
    if (figure.clientWidth !== width) draw();
  });
  draw();
})();

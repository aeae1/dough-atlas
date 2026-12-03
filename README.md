# Dough Atlas

[Dough Atlas](https://aeae1.github.io/dough-atlas/) is an interactive pizza dough workbench. Tune the bottom crispness, chew, airiness and fermentation flavor, then compare your formula with 29 published recipes in a rotatable 3D map. The default batch is one 13-inch round for the Solo Stove Pi or Pi Prime with 24 hours of preparation time. Select 12 inches for extra clearance.

The Research view compares baker’s percentages and links to the original recipes and 16 firsthand bake reports. The formula generator uses straight dough and instant dry yeast. The atlas also shows published butter, poolish and other specialty formulas so their differences are visible.

## How the model works

- The map uses standardized principal component analysis over hydration, salt, fat, sweetener, log-transformed yeast and time, and the refrigerated share of the ferment. The recipe point and its nearest references share that coordinate system.
- The generator weights straight-dough recipes by texture targets, available flour, fermentation time and oven. It adjusts the result for high heat, scales the dough by area and estimates yeast from a time-and-temperature schedule. Pan dough uses a different loading and handling sequence.
- Texture and flavor are qualitative estimates. The results depend on how fermentation progresses, the effective flour strength, actual stone temperature and how the pizza is shaped and topped. The Research view explains the weight conversions and evidence behind the controls.

## Run locally

Serve the static site with `python3 -m http.server 8000 --directory docs` and open [localhost:8000](http://localhost:8000). Run `npm test` with Node.js 20 or newer.

GitHub Pages serves the `docs` directory on `main`.


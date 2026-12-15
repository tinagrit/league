## Set up
1. Download **Data Dragon** from [Riot Games Dev Portal](https://developer.riotgames.com/docs/lol#data-dragon)
2. Extract and rename the directory to `dragontail`
3. Copy the directory and paste it under this directory
4. Set `PATCH_VERSION` in `scripts/script.js` to your patch version.
5. From the project root, run `python3 scripts/build_categories.py --patch <version>` with the same patch version to generate `scripts/categories.json`.
6. Run `python3 -m http.server 8000` from the project root and open [the game](http://localhost:8000/).

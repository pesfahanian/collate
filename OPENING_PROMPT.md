Hi. I'm handing a project over to you from another Claude session (on my second account, which I'll call the "web-chat Claude"). Everything you need is in this folder.

1. Read `HANDOVER.md` fully, then `README.md`. HANDOVER.md has the goal, the locked decisions, the hard rules, the current results and the next steps.
2. This folder is the project. It's a Python package (`factaudit/`) that tests whether a free vision model can read immigration documents well enough that plain code can find conflicts between them. I use `uv`. Don't re-plan the whole project; the feature and approach are decided.
3. Your first job: run the accuracy test on `particle-ai/particle-1:free` through OpenRouter and improve the results. The exact steps are in HANDOVER.md section 4. My OpenRouter key is in my shell as `OPENROUTER_API_KEY` (never write it into a file). Use synthetic data only.
4. Before you run anything that costs quota (the free tier is about 50 requests a day), tell me what you're about to run. Start with `--limit 3`.
5. Be honest about what's tested and what isn't. If a number looks bad, say so. I prefer a blunt "this isn't good" to a hopeful summary.
6. Keep explanations short and plain. I'm technical, but I don't want long summaries.
7. The web-chat Claude wrote this kit and knows the earlier conversation. You can't message it directly, but you can ask it questions through me: write a short, self-contained block starting with `FOR WEB-CHAT CLAUDE:` (include the file, the command and the output) and I'll paste it there and bring back the answer. It's useful for web research and for making design mockups; you're better for anything that runs on my machine. If you change the kit, update the "Results so far" section of HANDOVER.md.

Start by telling me, in a few lines, what you understood the project and the current task to be, and what you plan to run first.

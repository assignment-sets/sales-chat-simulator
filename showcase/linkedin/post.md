# LinkedIn

## Post

I built Chat2Sell, a live sales chat simulator for practicing objections, training reps, or running chat evaluations for BPO and sales roles.

Under the hood, the buyer chat and the grading are split: a 27B Qwen model on Groq handles the replies so it stays fast, and a separate decision model (Jev) scores each turn and makes the final win/loss call.

It's still an MVP — the core flow and billing work end to end, though there's plenty left to build. Next on my list is shareable tests with guest accounts so teams can send candidates a scenario and review how they did before hiring.

Live: https://chat2sell.in
Repo: https://github.com/assignment-sets/sales-chat-simulator

## Media

- ![Landing page hero and live simulator preview](/home/gourab/coding/saleschat/showcase/snapshots/landing.png)
- ![Interactive objection quiz section](/home/gourab/coding/saleschat/showcase/snapshots/landing-quiz.png)
- ![Practice hub with illustrated objection scenarios](/home/gourab/coding/saleschat/showcase/snapshots/chats.png)
- ![VeloCache Edge simulation with Deal Closed score](/home/gourab/coding/saleschat/showcase/snapshots/chat-room.png)
- ![Team dashboard analytics](/home/gourab/coding/saleschat/showcase/snapshots/dashboard.png)

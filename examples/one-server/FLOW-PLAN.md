# SD 1.1 flow plan: one server, then a system that survives a failure

Book: System Design Interview (Alex Xu, 2nd edition), Chapter 1, pages 5 to 14.
Traveller: Maya's request (a SoundShop customer). Crowd: other shoppers (from step 3).
Rule: every step must have an entry in "What moves". Last matched to the lesson: 3 December 2026.

| Step | Chapter | New or changed | What moves, from where to where | What changes when it arrives |
|---|---|---|---|---|
| 1 | One server | Browser, DNS, one server | Before the answer: an amber "address ?" lookup leaves the browser and turns back. After: the question goes to DNS and the address comes back | Browser shows the address |
| 2 | One server | Browser has the address | Request browser to server; the database layer inside the server flashes; reply back | Reply is an HTML page or JSON (control) |
| 3 | One server | Other shoppers | Crowd requests to the server and replies back; red "no reply" when the server is full | Load fills the server face; answered % drops; Maya shows "waiting" |
| 4 | Split | Database server; traffic set to 500 | Request to web server, query to database server, data back, reply back | Web server answers 400 a second, not 200 |
| 5 | Bigger or more | Traffic 1,000 a second | Same path, crowd much denser | Server block grows; load falls; the largest size answers every request |
| 6 | Bigger or more | Largest server; it stops during the sale | After the answer: every request reaches the stopped server and returns as "no reply" | Answered 0%; the gauge "Can one web server or database stop the site?" appears |
| 7 | Bigger or more | Second web server; both small again | All traffic still goes to server 1; nothing goes to server 2 | Server 2 shows "idle"; server 1 is full |
| 8 | Load balancer | Load balancer | DNS trip, then request to the load balancer, which alternates between servers | Load is shared; adding server 3 changes the split |
| 9 | Load balancer | Evening traffic; third web server by preset | Stop server 1: all requests go to servers 2 and 3 | Site keeps working; gauge points at the database |
| 10 | Database copies | Replica (the other block stays "Database" until the first write) | Read: web server to replica. On "Place an order": the block is renamed "Primary", order counts and the copy wire appear, the write goes to the primary, strip leg "A copy leaves for each replica", then a purple copy travels to the replica. Other shoppers start to write too | Order count rises on the primary first, then on the replica; the gauge "Replicas behind by" appears on a write |
| 11 | Database copies | Second replica | Reads alternate between replicas; stop one or both and reads move | With none running, reads go to the primary |
| 12 | Database copies | Order 1,043 on the primary | Before the answer: the copy of order 1,043 moves forward on the copy wire, slower and slower, and never arrives. Reads keep moving through the whole failure. After: the primary stops; a "save order" request gets "no reply"; a red ground label marks the lost copy; replica 1 is promoted; a new replica drops in. "Replay the failure" plays it again | Requests answered shows "reads only" until the promotion; new primary has 1,042 orders; order 1,043 is missing |
| 13 | Recap | Full system, Maya places an order | Maya's order: DNS, load balancer, web server, primary, copies to replicas, reply back. Question: where does the web server send the order? | Order count rises on the databases; the card says the load balancer is a single point of failure too |
| 14 | Recap | Say it back | Same full trip keeps running | none |
| Lab | Free lab | Five controls: traffic, web servers, web server 1, replicas running, Maya's request | Whatever the learner sets | All gauges |

Sample values (not from the book): requests per second, server capacities (200, 400, 800, 1,600 a second), server sizes (Small, Medium, Largest sold), IP addresses, order numbers, the times (a sale, evening), 12% of crowd requests are writes, `GET /headphones`, `POST /orders`, the names Maya and SoundShop.

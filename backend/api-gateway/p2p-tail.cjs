const fs=require("fs");
const b=fs.readFileSync("p2p-test.txt");
let s=b.toString("utf8").replace(/\0/g," ");
console.log(s.slice(-8000));

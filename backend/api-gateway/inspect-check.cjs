const fs=require("fs");
const b=fs.readFileSync("check-p2p.php");
console.log(b.length,JSON.stringify(b.slice(0,200).toString("utf8")));

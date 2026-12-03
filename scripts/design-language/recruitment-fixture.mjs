/* Local read-only public-data fixture for the conditional interest-form focus proof.
 * Never used by the website deployment or for real recruitment decisions. */
import http from 'node:http';
const payload={cycle:{name:'Local focus fixture',status:'DRAFT',opensAt:null,closesAt:null},events:[]};
const server=http.createServer((request,response)=>{
 response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
 response.end(JSON.stringify(request.url?.includes('/rpc/public_recruitment')?payload:[]));
});
server.listen(3158,'127.0.0.1',()=>console.log('Local synthetic public-recruitment fixture: 127.0.0.1:3158'));

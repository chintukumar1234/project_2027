const { initializeApp } = require("firebase/app");
const {getDatabase,ref,get,push,update,remove,onValue} = require("firebase/database");
const express = require('express');
const session = require('express-session');
const webpush = require('web-push');
const ws = require('ws');
const http = require('http');
const path = require('path');
const bcrypt = require('bcrypt');
const dotenv  = require('dotenv');
dotenv.config();
const app = express();
const port = process.env.PORT||3000;

app.use(express.json());
app.use(express.urlencoded({extended:true}));

const httpServer = http.createServer(app);
const wss = new ws.Server({server:httpServer});


const firebaseConfig=({
  apiKey: "AIzaSyAVWLIDjsmMcH2kfqiKwQ1-jFU6d6654pY",
  authDomain: "myproject-fdb4c.firebaseapp.com",
  databaseURL: "https://myproject-fdb4c-default-rtdb.firebaseio.com",
  projectId: "myproject-fdb4c",
  storageBucket: "myproject-fdb4c.firebasestorage.app",
  messagingSenderId: "600134367178",
  appId: "1:600134367178:web:ea8b0daa3928c7791c8133"
});

const initializeapp = initializeApp(firebaseConfig);
const db = getDatabase(initializeapp);

const ownersref= ref(db,'submit');
const product= ref(db,'user');
const subscribe_data = ref(db,'pushSubscriptions');
//firabase notification ..................................//.....................
if(!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY){
    throw new Error("public key and private key are not configured in .env");
}

if(!process.env.FIREBASE_SERVICE_ACCOUNT_PATH){
    throw new Error("firebase service account path is not configured in .env");
}

const serviceAccountPath = path.isAbsolute(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)?process.env.FIREBASE_SERVICE_ACCOUNT_PATH:path.resolve(__dirname,process.env.FIREBASE_SERVICE_ACCOUNT_PATH);
const serviceAccount = require(serviceAccountPath);

webpush.setVapidDetails(
    'mailto:chintukr32101@gmail.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
);

app.post('/subscribe',async(req,res)=>{
    const subscription = req.body;
    
    if(!subscription.subscriptions ||!subscription.subscriptions.endpoint ||!subscription.subscriptions.keys||!subscription.subscriptions.keys.p256dh ||!subscription.subscriptions.keys.auth){
        return res.status(400).json({success:false,message:'Invalid subscription'});
    }
    try {
        await push(ref(db,'pushSubscriptions'),subscription);
        res.status(201).json({success:true,message:'Subscription saved'});
    } catch (error) {
        console.log('Could not save push subsciption',error);
        res.status(500).json({success:false,message:'Could not save subscription'});
    }
});

async function sendPushNotification(title, body) {
  const snapshot = await get(ref(db, 'pushSubscriptions'));

  if (!snapshot.exists()) {
    return { success: true, sent: 0, failed: 0 };
  }

  const payload = JSON.stringify({ title, body });
  let sent = 0;
  let failed = 0;

  await Promise.all(
    Object.entries(snapshot.val()).map(async ([key, subscription]) => {
      try {
        await webpush.sendNotification(subscription.subscriptions, payload);
        sent += 1;
      } catch (error) {
        failed += 1;

        if (error.statusCode === 404 || error.statusCode === 410) {
          try {
            await remove(ref(db, `pushSubscriptions/${key}`));
          } catch (removeError) {
            console.error('Could not remove expired push subscription:', removeError);
          }
        } else {
          console.error('Could not send push notification:', error);
        }
      }
    })
  );

  return { success: failed === 0, sent, failed };
}

app.post('/send-notification', async (req, res) => {
  try {
    const notification = await sendPushNotification(
      req.body.title || 'Update',
      req.body.message || 'There is a new update for you.'
    );
    return res.status(200).json(notification);
  } catch (error) {
    console.error('Notification request failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Notification request failed'
    });
  }
});

//.............................................................................
app.use(session({
   name:'dashboard.sid',
   secret:process.env.SESSION_SECRET,
   resave:false,
   saveUninitialized:false,
   cookie:{
    httpOnly:true,
    secure:false,
    sameSite:'lax',
    maxAge:30*60*1000
   }
}));

function isAuthenticated(req,res,next){
    if(req.session && req.session.user){
        return next();
    }
    return res.redirect('login.html');
}
app.get('/dashboard',isAuthenticated,(req,res)=>{
    return res.sendFile(path.join(__dirname,'private','dashboard.html'));
});

app.get('/reffral.html', isAuthenticated, (req, res) => {
  res.sendFile(path.join(__dirname, 'private', 'reffral.html'));
});

app.use('/private',isAuthenticated);
app.use(express.static(path.join(__dirname,'public')));

app.post('/login',async(req,res)=>{
    const { username, password } = req.body;
    const user={
        username:'chintu',
        passwordhash:process.env.ADMIN_PASSWORD_HASH
    };
    if(username!==user.username || !user.passwordhash){
        return res.status(401).send({success:false,message:'Invalid username and passwordu'});
    }
    const valid =await bcrypt.compare(password,user.passwordhash);

    if(!valid){
        return res.status(401).send({success:false,message:'Invalid username and passwordv'});        
    }

    req.session.regenerate((err)=>{
        if(err){
            return res.status(500).send({success:false});
        }
        req.session.user={username:user.username};
        req.session.save((err)=>{
            if(err){
                return res.status(500).send({success:false,message:'Could not save session'});
            }
            return res.status(201).send({success:true,message:'Login successful'});               
        });
    });
});
//database name submit
app.get('/getdata',async(req,res)=>{
    try {
        const data = await get(ownersref);
        if(!data.exists()){
            return res.status(401).send({success:false});
        }
        return res.status(200).send({success:true,result:data.val()});
    } catch (error) {
        console.log(error);
        res.status(500).send({success:false,message:'Invalid json data getting'});
    }
});
//database name is user
app.get('/product_list',async(req,res)=>{
    try {
        const product_responce =await get(product);
        if(!product_responce.exists()){
            return res.status(401).send({success:false});
        }
        return res.status(200).send({success:true,result:product_responce});
    } catch (error) {
        console.log(error);
        res.status(500).send({success:false,message:'Invalid json data getting'});        
    }
});

app.get('/active_user',async(req,res)=>{
    try {
        const ownersref= ref(db,'owners');
        const product_responce =await get(ownersref);
        if(!product_responce.exists()){
            return res.status(401).send({success:false});
        }
        return res.status(200).send({success:true,result:product_responce});
    } catch (error) {
        console.log(error);
        res.status(500).send({success:false,message:'Invalid json data getting'});        
    }
});

app.get('/employ_data',async(req,res)=>{
    try {
        const ownersref= ref(db,'pushSubscriptions');
        const product_responce =await get(ownersref);
        if(!product_responce.exists()){
            return res.status(401).send({success:false});
        }
        return res.status(200).send({success:true,result:product_responce});
    } catch (error) {
        console.log(error);
        res.status(500).send({success:false,message:'Invalid json data getting'});        
    }
});


app.post('/insert_data',async(req,res)=>{
    try{
        const orderData = req.body;
        const userRef =push(ref(db,'owners'));
        await update(ref(db), {
        [`owners/${userRef.key}`]: orderData,
        [`submit/${userRef.key}`]: orderData
        });
        let notification;
        try {
            notification = await sendPushNotification('New order',`Customer: ${orderData.a || 'Unknown'} | Mobile: ${orderData.b || 'Not provided'}`);
        } catch (error) {
            console.error('Order saved, but push notification failed:', error);
            notification = { success: false, sent: 0, failed: 1 };
        }
        res.status(200).json({
            success: true,
            message: "Data inserted successfully",
            notification
        });
    }catch(error){
        console.error('Could not insert order:', error);
        res.status(500).json({success: false, message: "Something went wrong"});
    }
});

app.post('/update_slot',async(req,res)=>{
    try{
        const {parentKey, position, childCode}=req.body;
        await update(ref(db,`submit/${parentKey}`),{[position]:childCode});
        res.status(200).json({success: true,message: "Slot updated successfully"});
    }catch(error){
        console.error(error);
        res.status(500).json({success: false,message: "Update failed"});
    }
});

app.get('/latlng', (req, res) => {
    try {
        const ownersRef = ref(db, 'owners');
        onValue(ownersRef, (snapshot) => {
            if (snapshot.exists()) {
                const response = snapshot.val();
                res.status(200).json({success: true, data: response, message: "Fetched latitude and longitude"});
            } else {
                res.status(404).json({ success: false, message: "No data found"});
            }
        }, {
            onlyOnce: true
        });

    } catch (error) {
        console.log(error);
        if (!res.headersSent) { res.status(500).json({success: false,message: "Unable to fetch data"});
        }
    }
});

function heartbit(){
    return this.isAlive=true;
}

function broadcast(){
    const clientCount = [...wss.clients].filter(client => client.readyState === ws.OPEN).length;
    wss.clients.forEach((client)=>{
        if(client.readyState===ws.OPEN){
            client.send(JSON.stringify({type:'client_number',number:clientCount}));
        }
    });
}

async function updatelat_lng(driverid, lat, lng ,accuracy) {
    if (typeof driverid !== 'string' || !driverid) {
        console.error('Cannot update location without a driver ID');
        return;
    }

    const result = await get(subscribe_data);

    if (!result.exists()) {
        console.error('No push subscriptions found for location update');
        return;
    }

    const matches = Object.entries(result.val())
        .filter(([, data]) => data && data.DriverId === driverid);

    if (matches.length === 0) {
        console.error(`No push subscription found for driver ID ${driverid}`);
        return;
    }

    const locationUpdate = { lat, lng };
    if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
        locationUpdate.accuracy = accuracy;
    }

    await Promise.all(matches.map(([key]) =>
        update(ref(db, `pushSubscriptions/${key}`), locationUpdate)
    ));
}

/* One Firebase listener for the whole server (not one per connection) */
function driverMessage(r) {
  return JSON.stringify({
    type: 'lat_lng_driverid',
    driver_id: r.DriverId,          // the page expects driver_id
    lat: r.lat,
    lng: r.lng,
    accuracy: r.accuracy
  });
}

let latestDrivers = [];

onValue(subscribe_data, (snapshot) => {
  latestDrivers = snapshot.exists()? Object.values(snapshot.val()).filter(r =>r && r.DriverId && Number.isFinite(r.lat) && Number.isFinite(r.lng)): [];
  wss.clients.forEach((client) => {
    if (client.readyState === ws.OPEN) {
      latestDrivers.forEach(r => client.send(driverMessage(r)));
    }
  });
});

wss.on('connection',(socket)=>{

    console.log("connected successfully");
    socket.isAlive=true;
    broadcast();
    socket.on('pong',heartbit);

    socket.on('message',async (message)=>{
        let response;
        try {
            response = JSON.parse(message.toString());
        } catch (error) {
            console.error('Received invalid WebSocket JSON:', error);
            return;
        }

        if(response.type==='lat_lng'){
            const {lat,lng,driverId,accuracy }=response;
            if(typeof lat!=='number' || !Number.isFinite(lat) || typeof lng!=='number' || !Number.isFinite(lng)){
                console.error('Received invalid latitude/longitude:', response);
                return;
            }
            try {
                await updatelat_lng(driverId, lat, lng, accuracy);
            } catch (error) {
                console.error('Could not update subscription location:', error);
            }
        }
    });

    // Give a newly connected client the last known driver positions right away
    latestDrivers.forEach(r => {
      if (socket.readyState === ws.OPEN) socket.send(driverMessage(r));
    });

    socket.on('close',()=>{
        console.log("frontent is disconnected !");
        broadcast();
    });

    socket.on('error',(err)=>{
        console.log("socket error:",err.message);
    });
});

let interval=setInterval(() => {
     wss.clients.forEach((client)=>{
        if(client.isAlive===false){
            console.log("the connection is terminating");
            return client.terminate();
        }
        client.isAlive=false;
        client.ping();
     });
},3000);

wss.on('close',()=>{
    clearInterval(interval);
});

httpServer.listen(port,()=>{
    console.log(`server is runing on port http://localhost:${port}`);
});
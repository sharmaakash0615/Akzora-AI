// here we are creating a middleware to protect our routes and ensure that only authenticated users can access them. We will use JWT (JSON Web Tokens) for authentication and authorization.


// import jwt from 'jsonwebtoken';
// import User from '../models/User.js';

// export const protect = async (req, res,next) => {
//     let token = req.headers.authorization;

//     try {
//         const decoded = jwt.verify(token, process.env.JWT_SECRET);
//         const userId = decoded.id;

//         const user = await User.findById(userId);

//         if (!user) {
//             return res.json({
//                 success: false,
//                 message: "Not authorized, user not found"
//             });
//         }

//    req.user = user;
// next();

// } catch (error) {
//     res.status(401).json({
//         message: "Not authorized, token failed"
//     });
// }
// }




import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
    let token = req.headers.authorization;

    try {
        if (!token || !token.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "No token provided"
            });
        }

        token = token.split(" ")[1];

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const userId = decoded.id;

        const user = await User.findById(userId);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, user not found"
            });
        }

        req.user = user;
        next();

    } catch (error) {
    console.log("JWT Error:", error.message);

    return res.status(401).json({
        success: false,
        message: error.message
    });
}
};





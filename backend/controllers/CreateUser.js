import User from '../model/User.js';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import Branch from '../model/Branch.js';
import TrainingProgress from '../model/Trainingprocessschema.js';
import Module from '../model/Module.js';
import { Training } from '../model/Traning.js';
import Admin from '../model/Admin.js';
import Notification from '../model/Notification.js';
import Otp from '../model/Otp.js';
import { sendCompletionEmail, sendOtpEmail } from '../utils/sendEmail.js';
import { getAccessibleStoreIds, isFullAccessAdmin, isBranchMatchingDeptOrWorkingBranch } from '../lib/permissions.js';
dotenv.config()

// Adjust the path to your TrainingProgress model

export const createUser = async (req, res) => {
  try {
    const {
      username,
      email,
      empID,
      password,
      locCode,
      designation,
      location,
      workingBranch,
      phoneNumber,
    } = req.body;

    // Check if the username, email, or empID already exists
    const normalizedEmail = (email || '').toLowerCase().trim();
    const normalizedEmpID = (empID || '').toUpperCase().trim();
    const normalizedUsername = (username || '').trim();

    const existingUser = await User.findOne({
      $or: [
        { email: normalizedEmail },
        { empID: normalizedEmpID },
        { username: normalizedUsername }
      ]
    });

    if (existingUser) {
      let duplicateField = 'user';
      if (existingUser.empID === normalizedEmpID) duplicateField = `Employee ID (${normalizedEmpID})`;
      else if (existingUser.email === normalizedEmail) duplicateField = `Email (${normalizedEmail})`;
      else if (existingUser.username === normalizedUsername) duplicateField = `Username (${normalizedUsername})`;
      return res.status(400).json({ message: `${duplicateField} already exists.` });
    }

    let processedLocCode = locCode;
    if (typeof locCode === 'string') {
      if (locCode.includes(',')) {
        processedLocCode = locCode.split(',').map(s => s.trim());
      }
    }

    // Create a new user
    const newUser = new User({
      username: normalizedUsername,
      email: normalizedEmail,
      empID: normalizedEmpID,
      password: password ? await bcrypt.hash(String(password).trim(), 10) : "",
      location,
      locCode: processedLocCode,
      designation,
      workingBranch,
      phoneNumber: phoneNumber || "",
      source: 'app',
    });

    // Save user first so newUser._id is persisted
    await newUser.save();

    // Fetch all mandatory training based on the user role (designation)
    const flatten = (str) => String(str || '').toLowerCase().replace(/\s+/g, '');
    const flatDesignation = flatten(designation);

    const allTrainings = await Training.find({
      Trainingtype: 'Mandatory'
    }).populate('modules');

    const mandatoryTraining = allTrainings.filter(training =>
      Array.isArray(training.Assignedfor) && training.Assignedfor.some(role => flatten(role) === flatDesignation)
    );

    const deadlineDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const trainingAssignments = mandatoryTraining.map(async (training) => {
      try {
        const existingProgress = await TrainingProgress.findOne({
          userId: newUser._id,
          trainingId: training._id
        });

        if (existingProgress) {
          return;
        }

        const validModules = (training.modules || []).filter(Boolean);

        const trainingProgress = new TrainingProgress({
          userId: newUser._id,
          trainingId: training._id,
          trainingName: training.trainingName,
          deadline: deadlineDate,
          pass: false,
          modules: validModules.map(module => ({
            moduleId: module._id,
            pass: false,
            videos: (module.videos || []).map(video => ({
              videoId: video._id,
              pass: false,
            })),
          })),
        });

        await trainingProgress.save();
      } catch (error) {
        console.error(`❌ Error assigning training "${training.trainingName}" to ${newUser.empID}:`, error.message);
      }
    });

    await Promise.all(trainingAssignments);

    return res.status(201).json({
      message: 'User created successfully, and mandatory training progress created.',
      user: newUser,
      note: 'Mandatory trainings are handled separately from assigned trainings'
    });
  } catch (error) {
    console.error('Error creating user:', error);
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0] || 'field';
      return res.status(400).json({
        message: `An employee with this ${field} already exists.`,
        error: error.message,
      });
    }
    return res.status(500).json({
      message: error.message || 'An error occurred while creating the user.',
      error: error.message,
    });
  }
};



export const loginUser = async (req, res) => {
  const { email, empID, password } = req.body;

  try {
    const loginIdentifier = String(empID || email || '').trim();
    const normalizedPassword = String(password || '').trim();

    // Input validation
    if (!loginIdentifier || !normalizedPassword) {
      return res.status(400).json({ message: 'Employee ID or email and password are required' });
    }

    // Check if user exists by empID first
    let user = await User.findOne({
      empID: { $regex: `^${loginIdentifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
    });

    // Fallback to checking by email if not found
    if (!user) {
      user = await User.findOne({ email: loginIdentifier.toLowerCase() });
    }

    if (!user) {
      return res.status(401).json({ message: 'Employee not found' });
    }

    const isPasswordMatch = user.password ? await bcrypt.compare(normalizedPassword, user.password) : false;
    if (!isPasswordMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Ensure JWT secret is available
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT secret is not defined in environment variables');
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user._id, email: user.email, role: user.role }, // Add claims if required
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    // Track user login
    try {
      const { detectDeviceInfo, getLocationFromIP } = await import('../utils/deviceDetection.js');
      const userAgent = req.headers['user-agent'] || 'Unknown';
      const ipAddress = req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'] || 'Unknown';
      
      // Detect device information
      const deviceInfo = detectDeviceInfo(userAgent, ipAddress);
      const location = await getLocationFromIP(ipAddress);
      
      // Import UserLoginSession model
      const UserLoginSession = (await import('../model/UserLoginSession.js')).default;
      
      // Create login session
      const loginSession = new UserLoginSession({
        userId: user._id,
        username: user.username,
        email: user.email,
        ...deviceInfo,
        location,
        ipAddress
      });
      
      await loginSession.save();
      
      // Store session ID in response for logout tracking
      const sessionId = loginSession._id;
      
      // Send response
      res.status(200).json({
        message: 'Login successful',
        token,
        sessionId, // Include session ID for logout tracking
        user: {
          username: user.username,
          name: user.username,
          email: user.email,
          empID: user.empID,
          location: user.location,
          workingBranch: user.workingBranch,
        },
      });
    } catch (trackingError) {
      console.error('Error tracking login:', trackingError);
      // Still send successful response even if tracking fails
      res.status(200).json({
        message: 'Login successful',
        token,
        user: {
          username: user.username,
          name: user.username,
          email: user.email,
          empID: user.empID,
          location: user.location,
          workingBranch: user.workingBranch,
        },
      });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const flutterLogin = async (req, res) => {
  const { empID, password, email } = req.body;

  try {
    const rawEmpID = String(empID || email || '').trim();
    const normalizedEmpID = rawEmpID.toLowerCase();
    const normalizedPassword = String(password || '').trim();

    if (!normalizedEmpID || !normalizedPassword) {
      return res.status(400).json({ message: 'Employee ID and password are required' });
    }

    // Helper to build flexible case and space-tolerant regex for Employee IDs (EMP, Emp, emp, EMP 123, emp123, etc.)
    const buildEmpIdRegex = (str) => {
      const trimmed = str.trim();
      const noSpace = trimmed.replace(/\s+/g, '');
      const escaped = noSpace.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flexPattern = escaped.replace(/([a-zA-Z]+)(\d+)/, '$1\\s*$2');
      return new RegExp(`^${flexPattern}$`, 'i');
    };

    // 1. Check if the user is an Admin
    const empIdRegex = buildEmpIdRegex(rawEmpID);
    const escapedRaw = rawEmpID.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const adminQuery = {
      $or: [
        { EmpId: empIdRegex },
        { email: { $regex: `^${escapedRaw}$`, $options: 'i' } },
        { username: { $regex: `^${escapedRaw}$`, $options: 'i' } },
        { name: { $regex: `^${escapedRaw}$`, $options: 'i' } }
      ]
    };

    let adminUser = await Admin.findOne(adminQuery).populate('branches assignedClusters');
    let isMatchingAdmin = false;

    if (adminUser) {
      if (adminUser.registrationStatus === 'pending' || adminUser.isActive === false) {
        return res.status(403).json({
          success: false,
          message: 'Your registration request is pending approval by Admin.'
        });
      }
      if (adminUser.registrationStatus === 'declined') {
        return res.status(403).json({
          success: false,
          message: 'Your registration request was declined by Admin.'
        });
      }

      if (adminUser.password) {
        // Admin exists and has a password
        const isPasswordMatch = await bcrypt.compare(normalizedPassword, adminUser.password);
        if (isPasswordMatch) {
          isMatchingAdmin = true;
        } else {
          return res.status(401).json({ message: 'Incorrect password' });
        }
      } else {
        // Admin exists but has no password, verify with external API
        const axios = (await import('axios')).default;
        const ROOTMENTS_API_TOKEN = 'RootX-production-9d17d9485eb772e79df8564004d4a4d4';
        try {
          const verifyRes = await axios.post(
            'https://rootments.in/api/verify_employee',
            { employeeId: rawEmpID, password: normalizedPassword },
            {
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${ROOTMENTS_API_TOKEN}`,
              },
            }
          );
          if (verifyRes.data && verifyRes.data.status === 'success') {
            // Save hashed password for future normal logins
            adminUser.password = await bcrypt.hash(normalizedPassword, 10);
            await adminUser.save();
            isMatchingAdmin = true;
          } else {
            return res.status(401).json({ message: 'Incorrect password' });
          }
        } catch (err) {
          console.error('External admin auth error:', err.message);
          return res.status(401).json({ message: 'Authentication failed (external service error)' });
        }
      }
    }

    if (isMatchingAdmin && adminUser) {
      if (!process.env.JWT_SECRET) {
        throw new Error('JWT secret is not defined in environment variables');
      }

      const token = jwt.sign(
        { userId: adminUser._id, email: adminUser.email, empID: adminUser.EmpId, role: adminUser.role },
        process.env.JWT_SECRET,
        { expiresIn: '30d' }
      );

      const roleDisplayNames = {
        super_admin: 'Super Admin',
        admin: 'Admin',
        hr_admin: 'HR Admin',
        process_control_manager: 'Process Control Manager',
        cluster_admin: 'Cluster Admin',
        store_admin: 'Store Admin',
        warehouse_admin: 'Warehouse Admin',
        office_admin: 'Office Admin',
        telecaller: 'Telecaller',
        employee: 'Employee'
      };

      const userDesignation = roleDisplayNames[adminUser.role] || adminUser.role;
      let workingBranch = 'All Stores';
      let branchesPayload = adminUser.branches || [];
      let clustersPayload = adminUser.assignedClusters || [];

      if (adminUser.role === 'cluster_admin') {
        const clusterNames = (adminUser.assignedClusters || []).map(c => c.clusterName).filter(Boolean);
        const branchNames = (adminUser.branches || []).map(b => b.workingBranch).filter(Boolean);
        if (clusterNames.length > 0) {
          workingBranch = clusterNames.join(', ');
        } else if (branchNames.length > 0) {
          workingBranch = branchNames.join(', ');
        } else {
          workingBranch = 'Cluster Stores';
        }
      } else if (['super_admin', 'admin', 'hr_admin', 'process_control_manager', 'office_admin'].includes(adminUser.role)) {
        workingBranch = 'All Stores';
        if (!branchesPayload || branchesPayload.length === 0) {
          branchesPayload = await Branch.find({ isActive: true }).lean();
        }
        if (!clustersPayload || clustersPayload.length === 0) {
          const ClusterModel = (await import('../model/Cluster.js')).default;
          clustersPayload = await ClusterModel.find({}).lean();
        }
      } else if (adminUser.branches && adminUser.branches.length > 0) {
        workingBranch = adminUser.branches.map(b => b.workingBranch).filter(Boolean).join(', ') || adminUser.branches[0].workingBranch;
      }

      const adminLocCode = Array.isArray(adminUser.branches) && adminUser.branches.length > 0
        ? (adminUser.branches[0]?.locCode || '')
        : '';
      const { resolveQcBrand } = await import('../model/QualityCheck.js');
      const adminBrand = resolveQcBrand({
        locCode: adminLocCode,
        workingBranch: adminUser.branches?.[0]?.workingBranch || workingBranch,
      });

      const userResponsePayload = {
        id: adminUser._id,
        username: adminUser.name,
        name: adminUser.name,
        email: adminUser.email,
        empID: adminUser.EmpId,
        role: adminUser.role,
        designation: userDesignation,
        workingBranch: workingBranch,
        locCode: adminLocCode,
        brand: adminBrand,
        branches: branchesPayload,
        assignedClusters: clustersPayload,
        source: 'admin',
      };

      try {
        const { detectDeviceInfo, getLocationFromIP } = await import('../utils/deviceDetection.js');
        const userAgent = req.headers['user-agent'] || 'Unknown';
        const ipAddress = req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'] || 'Unknown';
        const deviceInfo = detectDeviceInfo(userAgent, ipAddress);
        const location = await getLocationFromIP(ipAddress);
        const UserLoginSession = (await import('../model/UserLoginSession.js')).default;

        const loginSession = new UserLoginSession({
          userId: adminUser._id,
          username: adminUser.name,
          email: adminUser.email,
          ...deviceInfo,
          location,
          ipAddress,
          loginSource: 'flutter-app-admin',
        });

        await loginSession.save();

        return res.status(200).json({
          message: 'Flutter login successful',
          token,
          sessionId: loginSession._id,
          user: userResponsePayload,
        });
      } catch (trackingError) {
        console.error('Error tracking flutter admin login:', trackingError);
        return res.status(200).json({
          message: 'Flutter login successful',
          token,
          user: userResponsePayload,
        });
      }
    }

    // 2. Fallback to standard User/Employee authentication
    const query = {
      $or: [
        { empID: empIdRegex },
        { email: { $regex: `^${escapedRaw}$`, $options: 'i' } }
      ]
    };

    let user = await User.findOne(query);
    let isAuthenticated = false;

    if (!user || !user.password) {
      // User doesn't exist locally, OR doesn't have a password. Fallback to external API.
      const axios = (await import('axios')).default;
      const ROOTMENTS_API_TOKEN = 'RootX-production-9d17d9485eb772e79df8564004d4a4d4';
      
      try {
        // 1. Verify credentials with external API
        const verifyRes = await axios.post(
          'https://rootments.in/api/verify_employee',
          { employeeId: rawEmpID, password: normalizedPassword },
          {
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${ROOTMENTS_API_TOKEN}`,
            },
          }
        );

        if (verifyRes.data && verifyRes.data.status === 'success') {
          isAuthenticated = true;
          
          if (!user) {
            const verifyData = verifyRes.data.data || {};
            const storeNameToLocCode = {
              'Z-EDAPALLY1': '144',
              'G-EDAPPALLY': '702',
              'SG-TRIVANDRUM': '700',
              'G-TRIVANDRUM': '700',
              'G.TRIVANDRUM': '700',
              'Z- EDAPPAL': '100',
              'Z.PERINTHALMANNA': '133',
              'Z.KOTTAKKAL': '122',
              'G.KOTTAYAM': '701',
              'G.PERUMBAVOOR': '703',
              'G.THRISSUR': '704',
              'G.CHAVAKKAD': '706',
              'G.CALICUT': '712',
              'G.VADAKARA': '708',
              'G.EDAPPAL': '707',
              'G.PERINTHALMANNA': '709',
              'G.KOTTAKKAL': '711',
              'G.MANJERI': '710',
              'G.PALAKKAD': '705',
              'G.KALPETTA': '717',
              'G.KANNUR': '716',
              'G.MG ROAD': '718',
              'SG MG ROAD': '718',
              'SUITOR GUY MG ROAD': '718',
              'BB MG ROAD': '155',
              'BB.MG ROAD': '155',
              'B-MG ROAD': '155',
              'BRIDES BERRY MG ROAD': '155',
              'BRIDESBERRY MG ROAD': '155',
              'DAPPR SQUAD': '555',
              'OFFICE': '102',
              'PRODUCTION': '101',
              'WAREHOUSE': '103',
              'NO STORE': '102' // Assigning telecallers/no store to office
            };

            const storeName = (verifyData.Store || '').toUpperCase();
            let locCode = storeNameToLocCode[storeName] || '1';

            let email = `${rawEmpID.toLowerCase()}@company.com`;
            let phone = '';

            // Attempt to get additional details like email/phone, but don't fail if it doesn't work
            try {
              const detailsRes = await axios.post(
                'https://rootments.in/api/employee_range',
                { startEmpId: rawEmpID, endEmpId: rawEmpID },
                {
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${ROOTMENTS_API_TOKEN}`,
                  },
                }
              );
              const extEmp = detailsRes.data?.data?.[0];
              if (extEmp) {
                if (extEmp.email) email = extEmp.email;
                if (extEmp.phone) phone = extEmp.phone;
                if (extEmp.store_code) locCode = extEmp.store_code;
              }
            } catch (e) {
              console.log("Could not fetch extra details, using verify response data");
            }

            // Create the user with lowercase empID and 'app' source
            user = new User({
              username: verifyData.name || rawEmpID,
              email: email,
              empID: rawEmpID.toLowerCase(), // Ensure it is lowercase
              designation: verifyData.role || '',
              workingBranch: verifyData.Store || 'No Store',
              locCode: locCode,
              phoneNumber: phone,
              source: 'app', // Set to 'app' so it shows up in Admin dashboard
              password: await bcrypt.hash(normalizedPassword, 10),
            });
            await user.save();
          } else {
            // User exists locally but didn't have a password. Save it for next time.
            user.password = await bcrypt.hash(normalizedPassword, 10);
            await user.save();
          }
        } else {
          return res.status(401).json({ message: 'Incorrect password' });
        }
      } catch (err) {
        console.error('External authentication error:', err.message);
        return res.status(401).json({ message: 'Authentication failed (external service error)' });
      }
    } else {
      // User exists locally and HAS a password. Verify normally.
      const isPasswordMatch = await bcrypt.compare(normalizedPassword, user.password);
      if (!isPasswordMatch) {
        return res.status(401).json({ message: 'Incorrect password' });
      }
      isAuthenticated = true;
    }

    if (!isAuthenticated || !user) {
      return res.status(401).json({ message: 'Authentication failed' });
    }

    if (user.registrationStatus === 'pending') {
      return res.status(403).json({
        success: false,
        message: 'Your registration request is pending approval by Admin.'
      });
    }

    if (user.registrationStatus === 'declined') {
      return res.status(403).json({
        success: false,
        message: 'Your registration request was declined by Admin.'
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error('JWT secret is not defined in environment variables');
    }

    const token = jwt.sign(
      { userId: user._id, email: user.email, empID: user.empID, role: user.role || 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    // Resolve canonical locCode for the employee (handles string, number, array, or branch lookup fallback)
    let resolvedLocCode = '';
    if (Array.isArray(user.locCode) && user.locCode.length > 0) {
      resolvedLocCode = String(user.locCode[0] || '').trim();
    } else if (user.locCode !== undefined && user.locCode !== null) {
      resolvedLocCode = String(user.locCode).trim();
    }
    if ((!resolvedLocCode || resolvedLocCode === '1') && user.workingBranch) {
      const escapedBranch = String(user.workingBranch).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchedBranch = await Branch.findOne({
        workingBranch: { $regex: `^${escapedBranch}$`, $options: 'i' }
      }).select('locCode').lean();
      if (matchedBranch?.locCode) {
        resolvedLocCode = String(matchedBranch.locCode).trim();
      }
    }

    const { resolveQcBrand } = await import('../model/QualityCheck.js');
    const resolvedBrand = resolveQcBrand({
      locCode: resolvedLocCode,
      workingBranch: user.workingBranch,
    });

    const employeeUserPayload = {
      id: user._id,
      username: user.username,
      name: user.username,
      email: user.email,
      empID: user.empID,
      designation: user.designation,
      workingBranch: user.workingBranch,
      locCode: resolvedLocCode,
      brand: resolvedBrand,
      source: user.source,
    };

    try {
      const { detectDeviceInfo, getLocationFromIP } = await import('../utils/deviceDetection.js');
      const userAgent = req.headers['user-agent'] || 'Unknown';
      const ipAddress = req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'] || 'Unknown';
      const deviceInfo = detectDeviceInfo(userAgent, ipAddress);
      const location = await getLocationFromIP(ipAddress);
      const UserLoginSession = (await import('../model/UserLoginSession.js')).default;

      const loginSession = new UserLoginSession({
        userId: user._id,
        username: user.username,
        email: user.email,
        ...deviceInfo,
        location,
        ipAddress,
        loginSource: 'flutter-app',
      });

      await loginSession.save();

      return res.status(200).json({
        message: 'Flutter login successful',
        token,
        sessionId: loginSession._id,
        user: employeeUserPayload,
      });
    } catch (trackingError) {
      console.error('Error tracking flutter login:', trackingError);
      return res.status(200).json({
        message: 'Flutter login successful',
        token,
        user: employeeUserPayload,
      });
    }
  } catch (error) {
    console.error('Flutter login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const GetAllUser = async (req, res) => {
  try {
    let query = {};

    if (req.admin?.userId) {
      const adminId = req.admin.userId;
      const admin = await Admin.findById(adminId);
      if (admin && !isFullAccessAdmin(admin.role)) {
        const accessibleStoreIds = await getAccessibleStoreIds(adminId);
        const branches = await Branch.find({ _id: { $in: accessibleStoreIds } });
        const locCodes = branches.map(b => String(b.locCode));
        const allUsers = await User.find({});
        const matchedUserIds = allUsers.filter(u => {
          const loc = Array.isArray(u.locCode) ? u.locCode : [u.locCode];
          if (loc.some(l => locCodes.includes(String(l))) && u.locCode !== '700') return true;
          return branches.some(b => isBranchMatchingDeptOrWorkingBranch(b, u.workingBranch));
        }).map(u => u._id);

        query = { _id: { $in: matchedUserIds } };
      }
    }

    const response = await User.find(query);

    // Check if no users were found
    if (response.length === 0) {
      return res.status(200).json({
        data: []
      });
    }

    const TodayDate = new Date();

    const usercount = response.map((item) => {
      const trainingCount = item.training?.length || 0;
      const assignedAssessmentsCount = item.assignedAssessments?.length || 0;

      // Safely calculate counts for pass/fail, ensuring that the array exists
      const passCountTraining = item.training?.filter(training => training.pass === true).length || 0;
      const passCountAssessment = item.assignedAssessments?.filter(assessment => assessment.pass === true).length || 0;

      const AssessmentDue = item.assignedAssessments?.filter(assessment => assessment.deadline < TodayDate).length || 0;
      const Trainingdue = item.training?.filter(training => training.deadline < TodayDate).length || 0;

      // Calculate pass percentages with rounding
      const passCountAssessmentPercentage = assignedAssessmentsCount > 0 ? Math.round((passCountAssessment / assignedAssessmentsCount) * 100) : 0;
      const passCountTrainingPercentage = trainingCount > 0 ? Math.round((passCountTraining / trainingCount) * 100) : 0;

      return {
        username: item.username,
        _id: item._id,
        workingBranch: item.workingBranch,
        empID: item.empID,
        trainingCount,
        passCountAssessment: passCountAssessmentPercentage,
        passCountTraining: passCountTrainingPercentage,
        assignedAssessmentsCount,
        AssessmentDue,
        designation: item.designation,
        Trainingdue
      };
    });

    return res.status(200).json({
      data: usercount
    });

  } catch (error) {
    console.error('❌ Error in GetAllUser:', error);
    return res.status(500).json({
      message: 'Internal server error',
      error: error.message
    });
  }
};




export const createBranch = async (req, res) => {
  const { address, locCode, location, manager, phoneNumber, workingBranch } = req.body;
  console.log(address, locCode, location, manager, phoneNumber, workingBranch);

  try {
    // Check if branch already exists
    const existingBranch = await Branch.findOne({ locCode });
    if (existingBranch) {
      return res.status(400).json({ message: "Branch already exists" });
    }

    // Create a new branch
    const newBranch = new Branch({
      address,
      locCode,
      location,
      manager,
      phoneNumber,
      workingBranch,
    });

    const savedBranch = await newBranch.save();

    if (savedBranch) {
      // Fetch all super_admins and admins from Admin collection
      const superAdmins = await Admin.find({ role: { $in: ["super_admin", "admin"] } });

      // Update each super_admin by adding the new branch _id to their branches array
      await Promise.all(
        superAdmins.map(async (admin) => {
          admin.branches.push(savedBranch._id);
          await admin.save();
        })
      );

      return res.status(201).json({ message: "Branch created successfully", data: savedBranch });
    }
  } catch (error) {
    console.error("Error creating branch:", error.message);
    res.status(500).json({ message: "Branch creation failed", error: error.message });
  }
};


export const GetBranch = async (req, res) => {
  try {
    // Public access (no token) — return all branches for signup dropdown
    if (!req.admin?.userId) {
      const allBranches = await Branch.find({}).select('locCode workingBranch location clusterId').populate('clusterId').lean();
      return res.status(200).json({ message: 'Data found', data: allBranches });
    }

    const AdminId = req.admin.userId;
    const accessibleStoreIds = await getAccessibleStoreIds(AdminId);

    const branches = await Branch.find({ _id: { $in: accessibleStoreIds } }).populate('clusterId');

    if (branches.length === 0) {
      return res.status(200).json({ message: "Data found", data: [] });
    }

    const branchesWithCounts = await Promise.all(branches.map(async (branch) => {
      const branchLocCode = String(branch.locCode);
      const query = {
        $or: [
          { locCode: branchLocCode },
          { locCode: "All" },
          { locCode: { $regex: new RegExp(`(^|,\\s*)${branchLocCode}(,|\\s*$)`) } }
        ]
      };
      const userCount = await User.countDocuments(query);
      const usersInBranch = await User.find(query);
      let totalTrainingCount = 0;
      let totalAssessmentCount = 0;
      for (const user of usersInBranch) {
        totalTrainingCount += (user.training || []).length;
        totalAssessmentCount += (user.assignedAssessments || []).length;
      }
      return { ...branch.toObject(), userCount, totalTrainingCount, totalAssessmentCount };
    }));

    return res.status(200).json({ message: "Data found", data: branchesWithCounts });

  } catch (error) {
    console.error('❌ Error in GetBranch:', error);
    res.status(500).json({ message: "Internal server error", error: error.message });
  }
};



export const GetuserTraining = async (req, res) => {
  const { empID } = req.query; // Extract empID from query instead of email

  try {
    // Find user based on empID and populate training and modules separately
    const user = await User.findOne({ empID })
      .populate({
        path: 'training.trainingId', // Populate the training details

      });

    // Check if user exists
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Fetch all training progress using user ID
    const trainingProgress = await TrainingProgress.find({ userId: user._id });

    // Process each training to calculate completion percentages
    // Filter out mandatory trainings - only return assigned trainings
    const trainingDetails = user.training
      .filter(training => {
        // Check if this is a mandatory training
        const trainingType = training.trainingId.Trainingtype;
        const isMandatory = trainingType === 'Mandatory' || trainingType === 'mandatory';
        
        if (isMandatory) {
          console.log(`Skipping mandatory training "${training.trainingId.trainingName}" from GetuserTraining API`);
          return false; // Skip mandatory trainings
        }
        
        return true; // Include assigned trainings
      })
      .map(training => {
      const progress = trainingProgress.find(p => p.trainingId.toString() === training.trainingId._id.toString());

      if (!progress) {
        return {
          trainingId: training.trainingId._id,
          name: training.trainingId.trainingName || 'Unknown Training',
          completionPercentage: 0
        };
      }

      let totalModules = 0;
      let completedModules = 0;
      let totalVideos = 0;
      let completedVideos = 0;

      // Iterate through modules and calculate completion
      progress.modules.forEach(module => {
        totalModules++;
        if (module.pass) completedModules++;

        module.videos.forEach(video => {
          totalVideos++;
          if (video.pass) completedVideos++;
        });
      });

      const moduleCompletionPercentage = totalModules > 0 ? (completedModules / totalModules) * 100 : 0;
      const videoCompletionPercentage = totalVideos > 0 ? (completedVideos / totalVideos) * 100 : 0;
      const overallCompletionPercentage = (moduleCompletionPercentage + videoCompletionPercentage) / 2;

      return {
        trainingId: training.trainingId._id,
        name: training.trainingId.trainingName || 'Unknown Training',
        completionPercentage: overallCompletionPercentage.toFixed(2)
      };
    });

    // Calculate the overall completion percentage for the user (average of all training completions)
    const totalCompletionPercentage = trainingDetails.reduce((sum, training) => sum + parseFloat(training.completionPercentage), 0);
    const userOverallCompletionPercentage = trainingDetails.length > 0 ? (totalCompletionPercentage / trainingDetails.length).toFixed(2) : 0;

    // Return user data with training completion percentages and overall completion percentage
    res.status(200).json({
      message: "Data found",
      data: {
        user,
        trainingProgress: trainingDetails,
        userOverallCompletionPercentage // Include overall user completion percentage
      }
    });

  } catch (error) {
    console.error('Error finding user:', error.message);
    res.status(500).json({ message: "Server error while finding user" });
  }
};


export const GetuserTrainingprocess = async (req, res) => {
  const { userId, trainingId } = req.query; // Extract request body

  try {
    // First get the training progress
    const traingproess = await TrainingProgress.find({
      userId,
      trainingId
    }).populate('trainingId') // Only populate the training, not the nested modules
      .exec();

    if (!traingproess || traingproess.length === 0) {
      return res.status(404).json({ message: "No data" });
    }

    const trainingData = traingproess[0];
    
    // Get the actual module data with videos from Module collection
    const moduleIds = trainingData.trainingId.modules;
    const actualModules = await Module.find({ _id: { $in: moduleIds } });
    
    console.log('📚 Found modules:', actualModules.length);
    console.log('🎥 Sample video data:', actualModules[0]?.videos[0]);
    
    // Merge progress data with actual module data
    const enrichedModules = trainingData.modules.map(progressModule => {
      const actualModule = actualModules.find(m => m._id.toString() === progressModule.moduleId.toString());
      
      console.log('🔍 Processing module:', {
        progressModuleId: progressModule.moduleId.toString(),
        actualModuleFound: !!actualModule,
        actualModuleName: actualModule?.moduleName,
        actualModuleVideos: actualModule?.videos?.length || 0,
        progressVideos: progressModule.videos?.length || 0
      });
      
      if (actualModule) {
        console.log('🎥 Actual module videos:', actualModule.videos.map(v => ({
          id: v._id.toString(),
          title: v.title,
          videoUri: v.videoUri
        })));
        
        console.log('📊 Progress module videos:', progressModule.videos.map(v => ({
          videoId: v.videoId.toString()
        })));
        
        // Map progress videos with actual video data
        const enrichedVideos = actualModule.videos.map(actualVideo => {
          const progressVideo = progressModule.videos.find(pv => pv.videoId.toString() === actualVideo._id.toString());
          
          console.log('🔗 Video mapping:', {
            actualVideoId: actualVideo._id.toString(),
            actualVideoTitle: actualVideo.title,
            actualVideoUri: actualVideo.videoUri,
            progressVideoFound: !!progressVideo,
            progressVideoId: progressVideo?.videoId?.toString()
          });
          
          return {
            videoId: actualVideo._id,
            title: actualVideo.title,
            videoUri: actualVideo.videoUri, // This is the actual YouTube URL!
            videoTitle: actualVideo.title, // Add both title fields
            questions: actualVideo.questions,
            pass: progressVideo ? progressVideo.pass : false,
            watchTime: progressVideo ? progressVideo.watchTime : 0,
            totalDuration: progressVideo ? progressVideo.totalDuration : 0,
            watchPercentage: progressVideo ? progressVideo.watchPercentage : 0,
            lastWatchedAt: progressVideo ? progressVideo.lastWatchedAt : null
          };
        });
        
        console.log('✅ Enriched videos for module:', actualModule.moduleName, enrichedVideos.length);
        console.log('🎥 Sample enriched video:', enrichedVideos[0]);
        
        return {
          moduleId: actualModule._id,
          moduleName: actualModule.moduleName,
          description: actualModule.description,
          pass: progressModule.pass,
          videos: enrichedVideos
        };
      }
      
      console.log('⚠️ No actual module found for progress module:', progressModule.moduleId.toString());
      return progressModule;
    });

    // Calculate completion percentages
    let totalModules = 0;
    let completedModules = 0;
    let totalVideos = 0;
    let completedVideos = 0;

    enrichedModules.forEach(module => {
      totalModules++;
      if (module.pass) {
        completedModules++;
      }

      module.videos.forEach(video => {
        totalVideos++;
        if (video.pass) {
          completedVideos++;
        }
      });
    });

    // Calculate the completion percentages
    const moduleCompletionPercentage = totalModules > 0 ? (completedModules / totalModules) * 100 : 0;
    const videoCompletionPercentage = totalVideos > 0 ? (completedVideos / totalVideos) * 100 : 0;

    // Calculate overall percentage (average of module and video completion)
    const overallCompletionPercentage = (moduleCompletionPercentage + videoCompletionPercentage) / 2;

    // Return enriched data with actual video URLs
    const enrichedTrainingData = {
      ...trainingData.toObject(),
      modules: enrichedModules
    };

    console.log('✅ Returning enriched training data with', totalVideos, 'videos');

    res.status(200).json({
      message: "Data found",
      data: enrichedTrainingData,
      completionPercentage: overallCompletionPercentage.toFixed(2)
    });

  } catch (error) {
    console.error('Error in GetuserTrainingprocess:', error);
    res.status(500).json({ message: "Server error while finding user" });
  }
};


export const UpdateuserTrainingprocess = async (req, res) => {
  try {
    // Handle both query and body parameters for flexibility
    const { userId, trainingId, moduleId, videoId, watchTime, totalDuration } = {
      ...req.query,
      ...req.body
    };

    // Validate input parameters
    if (!userId || !trainingId || !moduleId || !videoId) {
      return res.status(400).json({ 
        success: false,
        message: "Missing required parameters: userId, trainingId, moduleId, videoId" 
      });
    }

    // Validate ObjectId format
    if (!userId.match(/^[0-9a-fA-F]{24}$/) || 
        !trainingId.match(/^[0-9a-fA-F]{24}$/) || 
        !moduleId.match(/^[0-9a-fA-F]{24}$/) || 
        !videoId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({ 
        success: false,
        message: "Invalid ObjectId format for one or more parameters" 
      });
    }

    // Find the training progress
    const trainingProgress = await TrainingProgress.findOne({ 
      userId, 
      trainingId 
    });

    if (!trainingProgress) {
      return res.status(404).json({ 
        success: false,
        message: "Training progress not found for this user and training" 
      });
    }

    // Find the module in the training progress
    const module = trainingProgress.modules.find(mod => 
      mod.moduleId.toString() === moduleId
    );

    if (!module) {
      return res.status(404).json({ 
        success: false,
        message: "Module not found in this training progress" 
      });
    }

    // Find the video in the module
    const video = module.videos.find(v => 
      v.videoId.toString() === videoId
    );

    if (!video) {
      return res.status(404).json({ 
        success: false,
        message: "Video not found in this module" 
      });
    }

    // Update video status if not already passed
    if (!video.pass) {
      video.pass = true;
      video.completedAt = new Date(); // Add completion timestamp
      
      // Store watch time data if provided
      if (watchTime && totalDuration) {
        video.watchTime = watchTime;
        video.totalDuration = totalDuration;
        video.watchPercentage = Math.round((watchTime / totalDuration) * 100);
      }
    }

    // Update module status if all videos are passed
    const allVideosPassed = module.videos.every(v => v.pass === true);
    if (allVideosPassed && !module.pass) {
      module.pass = true;
      module.completedAt = new Date(); // Add completion timestamp
    }

    // Update training status
    const allModulesPassed = trainingProgress.modules.every(mod => mod.pass === true);
    const wasAlreadyPassed = trainingProgress.pass === true;

    if (allModulesPassed) {
      trainingProgress.pass = true;
      trainingProgress.status = 'Completed';
      trainingProgress.completedAt = new Date(); // Add completion timestamp
    } else {
      trainingProgress.status = 'In Progress';
    }

    // Save updated training progress
    await trainingProgress.save();

    // Trigger notification if newly completed
    if (allModulesPassed && !wasAlreadyPassed) {
      await sendNotification({
        title: 'Training Completed',
        body: `Congratulations! You have completed the training program: "${trainingProgress.trainingName}"`,
        userIds: [userId],
        senderName: 'LMS System',
        category: 'Training'
      });
    }

    // Update User Collection
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ 
        success: false,
        message: "User not found" 
      });
    }

    // Update user training status
    const userTraining = user.training.find(train => 
      train.trainingId.toString() === trainingId
    );
    
    if (userTraining) {
      userTraining.status = trainingProgress.status;
      userTraining.pass = trainingProgress.pass;
      if (trainingProgress.completedAt) {
        userTraining.completedAt = trainingProgress.completedAt;
      }
    }

    // Save updated user status
    await user.save();

    // Calculate completion percentages for response
    const totalModules = trainingProgress.modules.length;
    const completedModules = trainingProgress.modules.filter(mod => mod.pass).length;
    const totalVideos = trainingProgress.modules.reduce((sum, mod) => sum + mod.videos.length, 0);
    const completedVideos = trainingProgress.modules.reduce((sum, mod) => 
      sum + mod.videos.filter(v => v.pass).length, 0
    );

    const moduleCompletionPercentage = totalModules > 0 ? (completedModules / totalModules) * 100 : 0;
    const videoCompletionPercentage = totalVideos > 0 ? (completedVideos / totalVideos) * 100 : 0;
    const overallCompletionPercentage = (moduleCompletionPercentage + videoCompletionPercentage) / 2;

    // Send success response
    res.status(200).json({
      success: true,
      message: "Training progress updated successfully",
      data: {
        trainingProgress: {
          id: trainingProgress._id,
          status: trainingProgress.status,
          pass: trainingProgress.pass,
          completedAt: trainingProgress.completedAt
        },
        user: {
          id: user._id,
          username: user.username,
          trainingStatus: userTraining ? userTraining.status : 'Not Found'
        },
        progress: {
          moduleCompletion: moduleCompletionPercentage.toFixed(2) + '%',
          videoCompletion: videoCompletionPercentage.toFixed(2) + '%',
          overallCompletion: overallCompletionPercentage.toFixed(2) + '%'
        }
      }
    });

  } catch (error) {
    console.error('Error updating training progress:', error.stack);
    res.status(500).json({ 
      success: false,
      message: "Server error while updating training progress",
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
};




export const GetuserTrainingprocessmodule = async (req, res) => {
  const { userId, trainingId, moduleId } = req.query; // Extract request query

  try {
    // Find training progress and populate nested fields
    const traingproess = await TrainingProgress.find({
      userId,
      trainingId
    })
      .populate({
        path: 'trainingId', // Populate trainingId first
        populate: {
          path: 'modules', // Populate modules inside trainingId
          populate: {
            path: 'videos', // Populate videos inside modules
          },
        },
      })
      .exec();

    // Check if data exists
    if (!traingproess || traingproess.length === 0) {
      return res.status(404).json({ message: "No data" });
    }

    // Extract the training data
    const trainingData = traingproess[0];

    // Filter the requested module by moduleId
    const selectedModule = trainingData.modules.find(
      (module) => module.moduleId.toString() === moduleId
    );

    // Check if module is found
    if (!selectedModule) {
      return res.status(404).json({ message: "Module not found" });
    }

    // Calculate completion percentages for the specific module
    let totalVideos = selectedModule.videos.length;
    let completedVideos = selectedModule.videos.filter((video) => video.pass).length;

    // Calculate percentage completion
    const videoCompletionPercentage = totalVideos > 0
      ? (completedVideos / totalVideos) * 100
      : 0;
    const moduledata = await Module.findById(selectedModule.moduleId);

    // Return response with module data and percentage completion
    res.status(200).json({
      message: "Module data found",
      data: selectedModule,
      moduledata: moduledata,
      completionPercentage: videoCompletionPercentage.toFixed(2) // Rounded to 2 decimal places
    });

  } catch (error) {
    console.error('Error finding module:', error.message);
    res.status(500).json({ message: "Server error while finding module" });
  }
};

// Unified training API that returns both assigned and mandatory trainings for a specific user
export const GetUserAllTrainings = async (req, res) => {
  const { empID } = req.query;

  try {
    console.log('🔍 Getting all trainings for user:', empID);

    // Validate empID parameter
    if (!empID) {
      return res.status(400).json({ message: "Employee ID (empID) is required" });
    }

    // 1. Find user based on empID
    const user = await User.findOne({ empID })
      .populate({
        path: 'training.trainingId',
      });

    if (!user) {
      console.log(`❌ User not found for empID: ${empID}`);
      return res.status(404).json({ 
        message: `User not found with employee ID: ${empID}`,
        empID: empID
      });
    }

    // 2. Fetch all training progress using user ID
    const trainingProgress = await TrainingProgress.find({ userId: user._id });

    // 3. Get user's role/designation for mandatory training filtering
    const userRole = user.designation || user.role || 'generalist';
    console.log('🔍 User role for mandatory training filtering:', userRole);

    // 4. Process assigned trainings (non-mandatory)
    const assignedTrainings = user.training
      .filter(training => {
        // Check if trainingId exists and is populated
        if (!training.trainingId) {
          console.log(`⚠️ Skipping training with null trainingId: ${training._id}`);
          return false;
        }
        
        const trainingType = training.trainingId.Trainingtype;
        const isMandatory = trainingType === 'Mandatory' || trainingType === 'mandatory';
        
        if (isMandatory) {
          console.log(`Skipping mandatory training "${training.trainingId.trainingName}" from assigned trainings`);
          return false;
        }
        
        return true;
      })
      .map(training => {
        // Additional safety check
        if (!training.trainingId) {
          console.log(`⚠️ Skipping training with null trainingId in map: ${training._id}`);
          return null;
        }
        
        const progress = trainingProgress.find(p => p.trainingId.toString() === training.trainingId._id.toString());

        if (!progress) {
          return {
            trainingId: training.trainingId._id,
            name: training.trainingId.trainingName || 'Unknown Training',
            completionPercentage: 0,
            type: 'assigned'
          };
        }

        let totalModules = 0;
        let completedModules = 0;
        let totalVideos = 0;
        let completedVideos = 0;

        progress.modules.forEach(module => {
          totalModules++;
          if (module.pass) completedModules++;

          module.videos.forEach(video => {
            totalVideos++;
            if (video.pass) completedVideos++;
          });
        });

        const moduleCompletionPercentage = totalModules > 0 ? (completedModules / totalModules) * 100 : 0;
        const videoCompletionPercentage = totalVideos > 0 ? (completedVideos / totalVideos) * 100 : 0;
        const overallCompletionPercentage = (moduleCompletionPercentage + videoCompletionPercentage) / 2;

        return {
          trainingId: training.trainingId._id,
          name: training.trainingId.trainingName || 'Unknown Training',
          completionPercentage: overallCompletionPercentage.toFixed(2),
          type: 'assigned',
          totalModules,
          completedModules,
          totalVideos,
          completedVideos
        };
      })
      .filter(training => training !== null); // Remove null values

    // 5. Get mandatory trainings that are assigned to user's role
    // Only include trainings specifically assigned to the user's role, not "All" or "No Role"
    const mandatoryTrainings = await Training.find({ 
      Trainingtype: 'Mandatory',
      Assignedfor: { $in: [userRole] } // Only include trainings assigned to user's specific role
    });

    console.log('🔍 User role:', userRole);
    console.log('🔍 Found mandatory trainings for role:', userRole, mandatoryTrainings.length);
    console.log('🔍 Mandatory training names:', mandatoryTrainings.map(t => t.trainingName));

    // 6. Process mandatory trainings with user-specific progress
    const processedMandatoryTrainings = await Promise.all(
      mandatoryTrainings.map(async (training) => {
        // Check if user has progress for this mandatory training
        const userProgress = trainingProgress.find(p => p.trainingId.toString() === training._id.toString());
        
        let totalModules = 0;
        let completedModules = 0;
        let totalVideos = 0;
        let completedVideos = 0;
        let completionPercentage = 0;

        if (userProgress) {
          // User has progress - calculate from their progress
          userProgress.modules.forEach(module => {
            totalModules++;
            if (module.pass) completedModules++;

            module.videos.forEach(video => {
              totalVideos++;
              if (video.pass) completedVideos++;
            });
          });

          const moduleCompletionPercentage = totalModules > 0 ? (completedModules / totalModules) * 100 : 0;
          const videoCompletionPercentage = totalVideos > 0 ? (completedVideos / totalVideos) * 100 : 0;
          completionPercentage = (moduleCompletionPercentage + videoCompletionPercentage) / 2;
        } else {
          // User has no progress - set to 0
          totalModules = training.modules.length;
          totalVideos = 0; // Will be calculated when modules are populated
        }

        return {
          trainingId: training._id,
          name: training.trainingName,
          completionPercentage: completionPercentage.toFixed(2),
          type: 'mandatory',
          totalModules,
          completedModules,
          totalVideos,
          completedVideos,
          assignedFor: training.Assignedfor,
          hasUserProgress: !!userProgress
        };
      })
    );

    // 7. Calculate overall completion percentage
    const allTrainings = [...assignedTrainings, ...processedMandatoryTrainings];
    const totalCompletionPercentage = allTrainings.reduce((sum, training) => sum + parseFloat(training.completionPercentage), 0);
    const userOverallCompletionPercentage = allTrainings.length > 0 ? (totalCompletionPercentage / allTrainings.length).toFixed(2) : 0;

    // 8. Return unified response
    res.status(200).json({
      message: "All trainings data found",
      data: {
        user: {
          _id: user._id,
          empID: user.empID,
          name: user.name,
          designation: user.designation,
          role: user.role
        },
        assignedTrainings,
        mandatoryTrainings: processedMandatoryTrainings,
        allTrainings: allTrainings,
        userOverallCompletionPercentage,
        userRole
      }
    });

  } catch (error) {
    console.error('Error in GetUserAllTrainings:', error);
    res.status(500).json({ message: "Server error while fetching trainings" });
  }
};

export const saveFcmToken = async (req, res) => {
  try {
    const { fcmToken } = req.body;
    if (!fcmToken) {
      return res.status(400).json({ success: false, message: 'fcmToken is required' });
    }

    const { userId } = req.user;

    // Update in User collection
    let updated = await User.findByIdAndUpdate(userId, { fcmToken }, { new: true });
    if (!updated) {
      // If not found in User, try Admin collection
      updated = await Admin.findByIdAndUpdate(userId, { fcmToken }, { new: true });
    }

    if (!updated) {
      return res.status(404).json({ success: false, message: 'User or Admin not found' });
    }

    return res.status(200).json({ success: true, message: 'FCM token saved successfully' });
  } catch (error) {
    console.error('Error saving FCM token:', error);
    return res.status(500).json({ success: false, message: 'Failed to save FCM token' });
  }
};

export const appSignUp = async (req, res) => {
  try {
    const {
      username,
      name,
      email,
      empID,
      userId,
      password,
      phoneNumber,
      workingBranch,
      locCode,
      branchId,
      branches
    } = req.body;

    const finalName = (username || name || '').trim();
    const finalEmail = (email || '').trim();
    const finalPassword = (password || '').trim();
    let finalEmpId = (empID || userId || '').trim();
    const finalPhone = (phoneNumber || '').trim();

    if (!finalName || !finalEmail || !finalPassword) {
      return res.status(400).json({
        success: false,
        message: 'Name/username, email, and password are required fields.'
      });
    }

    // Auto-generate empID if not provided
    if (!finalEmpId) {
      const adminCount = await Admin.countDocuments();
      const userCount = await User.countDocuments();
      let unique = false;
      let currentCount = adminCount + userCount;
      while (!unique) {
        finalEmpId = `EMP${String(currentCount + 1).padStart(3, '0')}`;
        const existingAdmin = await Admin.findOne({
          $or: [
            { EmpId: { $regex: `^${finalEmpId}$`, $options: 'i' } },
            { empID: { $regex: `^${finalEmpId}$`, $options: 'i' } }
          ]
        });
        const existingUser = await User.findOne({
          $or: [
            { empID: { $regex: `^${finalEmpId}$`, $options: 'i' } },
            { EmpId: { $regex: `^${finalEmpId}$`, $options: 'i' } }
          ]
        });
        if (!existingAdmin && !existingUser) {
          unique = true;
        } else {
          currentCount++;
        }
      }
    }

    // Verify OTP if provided in request body
    if (req.body.otp) {
      const otpRecord = await Otp.findOne({
        email: finalEmail.toLowerCase(),
        otp: String(req.body.otp).trim()
      });
      if (!otpRecord) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or expired OTP code.'
        });
      }
      await Otp.deleteMany({ email: finalEmail.toLowerCase() });
    }

    // Helper to build flexible case and space-tolerant regex for Employee IDs
    const buildEmpIdRegex = (str) => {
      const trimmed = str.trim();
      const noSpace = trimmed.replace(/\s+/g, '');
      const escaped = noSpace.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flexPattern = escaped.replace(/([a-zA-Z]+)(\d+)/, '$1\\s*$2');
      return new RegExp(`^${flexPattern}$`, 'i');
    };

    const signupEmpRegex = buildEmpIdRegex(finalEmpId);
    const escapedEmail = finalEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Check if account already exists by email or empID
    const existingUser = await User.findOne({
      $or: [
        { email: { $regex: `^${escapedEmail}$`, $options: 'i' } },
        { empID: signupEmpRegex },
        { EmpId: signupEmpRegex }
      ]
    });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email or Employee ID already exists.'
      });
    }

    const existingAdmin = await Admin.findOne({
      $or: [
        { email: { $regex: `^${escapedEmail}$`, $options: 'i' } },
        { EmpId: signupEmpRegex },
        { empID: signupEmpRegex }
      ]
    });
    if (existingAdmin) {
      return res.status(400).json({
        success: false,
        message: 'An administrative account with this email or Employee ID already exists.'
      });
    }

    // Resolve branch & locCode details if supplied (never default to '100' which is Z- Edappal!)
    let resolvedBranch = workingBranch || 'Default Store';
    let resolvedLocCode = locCode || [];

    const targetBranchId = branchId || (Array.isArray(branches) && branches.length > 0 ? branches[0] : null);
    if (targetBranchId) {
      const branchDoc = await Branch.findById(targetBranchId);
      if (branchDoc) {
        resolvedBranch = branchDoc.workingBranch;
        resolvedLocCode = [branchDoc.locCode];
      }
    }

    if (typeof resolvedLocCode === 'string') {
      if (resolvedLocCode.includes(',')) {
        resolvedLocCode = resolvedLocCode.split(',').map(s => s.trim());
      } else {
        resolvedLocCode = [resolvedLocCode.trim()];
      }
    }

    const hashedPassword = await bcrypt.hash(finalPassword, 10);

    const newUser = new User({
      username: finalName,
      email: finalEmail,
      empID: finalEmpId,
      password: hashedPassword,
      phoneNumber: finalPhone,
      designation: 'Employee',
      workingBranch: resolvedBranch,
      locCode: resolvedLocCode,
      source: 'app',
      registrationStatus: 'pending'
    });

    const savedUser = await newUser.save();

    // Create Admin notification for pending registration
    try {
      const notify = new Notification({
        title: 'New App User Registration Request',
        body: `${savedUser.username} (${savedUser.empID}) has requested registration via mobile app. Please accept or decline.`,
        Role: ['super_admin', 'admin', 'hr_admin'],
        category: 'Registration'
      });
      await notify.save();
    } catch (notifyErr) {
      console.error('Error creating registration notification:', notifyErr);
    }

    return res.status(201).json({
      success: true,
      message: 'Registration request submitted successfully! Your account is pending admin approval.',
      user: {
        id: savedUser._id,
        username: savedUser.username,
        name: savedUser.username,
        email: savedUser.email,
        empID: savedUser.empID,
        phoneNumber: savedUser.phoneNumber,
        designation: savedUser.designation,
        workingBranch: savedUser.workingBranch,
        locCode: savedUser.locCode,
        source: savedUser.source,
        registrationStatus: savedUser.registrationStatus
      }
    });

  } catch (error) {
    console.error('Error in appSignUp:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during sign up',
      error: error.message
    });
  }
};

export const sendOtp = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email || !String(email).trim()) {
            return res.status(400).json({ success: false, message: 'Email address is required.' });
        }

        const normalizedEmail = String(email).trim().toLowerCase();

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Store OTP in database (replace any existing OTP for this email)
        await Otp.deleteMany({ email: normalizedEmail });
        await Otp.create({ email: normalizedEmail, otp });

        // Send Email
        try {
            await sendOtpEmail({ email: normalizedEmail, otp });
        } catch (emailErr) {
            console.error('Error sending OTP email:', emailErr);
        }

        return res.status(200).json({
            success: true,
            message: `OTP sent successfully to ${normalizedEmail}`,
            ...(process.env.NODE_ENV !== 'production' ? { otp } : {})
        });
    } catch (error) {
        console.error('Error in sendOtp:', error);
        return res.status(500).json({ success: false, message: 'Failed to send OTP' });
    }
};

export const verifyOtp = async (req, res) => {
    try {
        const { email, otp } = req.body;
        if (!email || !otp) {
            return res.status(400).json({ success: false, message: 'Both email and otp are required.' });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const otpRecord = await Otp.findOne({ email: normalizedEmail, otp: String(otp).trim() });

        if (!otpRecord) {
            return res.status(400).json({ success: false, message: 'Invalid or expired OTP code.' });
        }

        return res.status(200).json({
            success: true,
            message: 'OTP verified successfully.'
        });
    } catch (error) {
        console.error('Error in verifyOtp:', error);
        return res.status(500).json({ success: false, message: 'Failed to verify OTP' });
    }
};


